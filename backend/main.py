import io
import re
from typing import List, Optional, Dict, Any
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import pandas as pd
from rapidfuzz import fuzz, process
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
import pdfplumber
from PIL import Image
import pytesseract

app = FastAPI(title="GovBOQ Multi-Format Reconciliation Engine")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class BOQRow(BaseModel):
    id: str
    itemCode: str
    pageNo: Optional[str] = "N/A"
    description: str
    unit: str
    masterUnit: Optional[str] = None
    quantity: float
    draftRate: float
    officialRate: Optional[float] = None
    draftAmount: float
    rectifiedAmount: float
    status: str
    matchPass: Optional[str] = None
    userDecision: Optional[str] = None

class ExportRequest(BaseModel):
    standard: str
    items: List[BOQRow]

# ---------------------------------------------------------
# Helpers
# ---------------------------------------------------------
def normalize_string(text: Any) -> str:
    if text is None or pd.isna(text):
        return ""
    return re.sub(r"\s+", " ", str(text)).strip().lower()

def normalize_code(code: Any) -> str:
    if code is None or pd.isna(code):
        return ""
    return str(code).strip().lower().replace(" ", "")

def normalize_unit(unit_str: str) -> str:
    u = normalize_string(unit_str)
    unit_map = {
        "cum": "cum", "cu.m": "cum", "cubic metre": "cum", "cubic meter": "cum",
        "sqm": "sqm", "sq.m": "sqm", "square metre": "sqm", "square meter": "sqm",
        "m": "metre", "mtr": "metre", "metre": "metre", "meter": "metre", "rmt": "metre",
        "kg": "kg", "nos": "nos", "each": "nos", "no": "nos",
        "quintal": "qtl", "qtl": "qtl", "tonne": "mt", "metric tonne": "mt", "job": "job"
    }
    return unit_map.get(u, u)

def parse_excel(file_bytes: bytes) -> pd.DataFrame:
    df = pd.read_excel(io.BytesIO(file_bytes))
    header_idx = None
    for idx in range(min(25, len(df))):
        row_str = " ".join([str(val).lower() for val in df.iloc[idx].values if pd.notna(val)])
        if any(k in row_str for k in ["description", "item", "particular"]) and \
           any(k in row_str for k in ["rate", "unit", "qty", "amount"]):
            header_idx = idx
            break
    if header_idx is not None:
        df.columns = df.iloc[header_idx]
        df = df.iloc[header_idx + 1:].dropna(how="all").reset_index(drop=True)
    return df

def parse_pdf(file_bytes: bytes) -> pd.DataFrame:
    rows = []
    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
        # Fast table extraction
        for page in pdf.pages:
            tables = page.extract_tables()
            for table in tables:
                for r in table:
                    if r and any(r):
                        cleaned_row = [re.sub(r"\s+", " ", str(c)).strip() if c else "" for c in r]
                        rows.append(cleaned_row)
    if not rows:
        return pd.DataFrame()
    return pd.DataFrame(rows[1:], columns=rows[0])

def parse_image_ocr(file_bytes: bytes) -> pd.DataFrame:
    image = Image.open(io.BytesIO(file_bytes)).convert("L")  # Grayscale for fast OCR
    raw_text = pytesseract.image_to_string(image)
    
    parsed_lines = []
    for line in raw_text.splitlines():
        line = line.strip()
        if not line:
            continue
        parts = re.split(r"\s{2,}|\t|\|", line)
        if len(parts) >= 3:
            parsed_lines.append(parts)
            
    if len(parsed_lines) > 1:
        return pd.DataFrame(parsed_lines[1:], columns=parsed_lines[0])
    return pd.DataFrame()

def ingest_multiple_files_to_df(files: List[UploadFile], file_bytes_list: List[bytes]) -> pd.DataFrame:
    all_dfs = []
    for upload_file, f_bytes in zip(files, file_bytes_list):
        fname = (upload_file.filename or "").lower()
        ext = fname.split(".")[-1]
        
        if ext in ["xlsx", "xls", "xlsm"]:
            df = parse_excel(f_bytes)
        elif ext == "pdf":
            df = parse_pdf(f_bytes)
        elif ext in ["jpg", "jpeg", "png", "webp", "bmp"]:
            df = parse_image_ocr(f_bytes)
        else:
            continue

        if not df.empty:
            all_dfs.append(df)

    if not all_dfs:
        raise HTTPException(status_code=400, detail="Could not extract data from the uploaded file(s).")

    combined_df = pd.concat(all_dfs, ignore_index=True)

    # Standardize Column Names
    standardized_cols = {}
    for col in combined_df.columns:
        c_str = normalize_string(col)
        if any(k in c_str for k in ["item no", "item code", "code no", "code", "item"]):
            standardized_cols[col] = "item_code"
        elif any(k in c_str for k in ["description", "particular", "specification", "detail"]):
            standardized_cols[col] = "description"
        elif any(k in c_str for k in ["page no", "page", "pg"]):
            standardized_cols[col] = "page_no"
        elif any(k in c_str for k in ["unit", "uom"]):
            standardized_cols[col] = "unit"
        elif any(k in c_str for k in ["qty", "quantity", "qnty"]):
            standardized_cols[col] = "quantity"
        elif any(k in c_str for k in ["rate", "official rate", "unit rate"]):
            standardized_cols[col] = "rate"

    return combined_df.rename(columns=standardized_cols)


# ---------------------------------------------------------
# Reconciliation Engine
# ---------------------------------------------------------
def run_multi_pass_audit(draft_df: pd.DataFrame, master_df: pd.DataFrame) -> List[BOQRow]:
    master_by_code: Dict[str, Dict[str, Any]] = {}
    master_descriptions: List[str] = []
    master_desc_lookup: Dict[str, Dict[str, Any]] = {}

    for idx, row in master_df.iterrows():
        raw_code = str(row.get("item_code", f"SOR-{idx+1}"))
        norm_code = normalize_code(raw_code)
        raw_desc = str(row.get("description", ""))
        clean_desc = normalize_string(raw_desc)
        raw_unit = str(row.get("unit", "nos"))
        norm_u = normalize_unit(raw_unit)
        page = str(row.get("page_no", "N/A"))
        rate_val = float(pd.to_numeric(row.get("rate", 0.0), errors="coerce") or 0.0)

        entry = {
            "item_code": raw_code,
            "norm_code": norm_code,
            "page_no": page,
            "description": raw_desc,
            "unit": raw_unit,
            "norm_unit": norm_u,
            "rate": rate_val
        }
        if norm_code:
            master_by_code[norm_code] = entry
        if clean_desc and len(clean_desc) > 5:
            master_descriptions.append(clean_desc)
            master_desc_lookup[clean_desc] = entry

    reconciled_items: List[BOQRow] = []

    for idx, row in draft_df.iterrows():
        d_code = str(row.get("item_code", "")).strip()
        norm_d_code = normalize_code(d_code)
        d_desc = str(row.get("description", "")).strip()
        clean_d_desc = normalize_string(d_desc)
        d_unit = str(row.get("unit", "nos")).strip()
        norm_d_unit = normalize_unit(d_unit)
        
        raw_qty = pd.to_numeric(row.get("quantity", 1.0), errors="coerce")
        qty = float(raw_qty) if pd.notnull(raw_qty) else 1.0
        
        raw_rate = pd.to_numeric(row.get("rate", 0.0), errors="coerce")
        d_rate = float(raw_rate) if pd.notnull(raw_rate) else 0.0
        draft_amt = round(qty * d_rate, 2)

        row_id = f"row-{idx+1}"
        matched_master = None
        matched_pass = None

        if norm_d_code and norm_d_code in master_by_code:
            matched_master = master_by_code[norm_d_code]
            matched_pass = "PASS_1_CODE_EXACT"

        if not matched_master and norm_d_code:
            for m_entry in master_by_code.values():
                if m_entry["norm_code"] == norm_d_code and abs(m_entry["rate"] - d_rate) < 0.01:
                    matched_master = m_entry
                    matched_pass = "PASS_2_CODE_RATE_MATCH"
                    break

        if not matched_master and len(clean_d_desc) > 8 and master_descriptions:
            best_match = process.extractOne(clean_d_desc, master_descriptions, scorer=fuzz.token_sort_ratio, score_cutoff=75.0)
            if best_match:
                matched_desc_str, score, _ = best_match
                matched_master = master_desc_lookup[matched_desc_str]
                matched_pass = f"PASS_3_FUZZY ({int(score)}%)"

        if matched_master:
            official_rate = matched_master["rate"]
            official_unit = matched_master["unit"]
            master_norm_unit = matched_master["norm_unit"]
            page_no = matched_master.get("page_no", "N/A")
            target_code = matched_master["item_code"] if not d_code else d_code

            if norm_d_unit != master_norm_unit:
                status = "UNIT_MISMATCH"
                rectified_rate = official_rate
            elif abs(official_rate - d_rate) > 0.01:
                status = "RATE_RECTIFIED"
                rectified_rate = official_rate
            else:
                status = "VERIFIED"
                rectified_rate = official_rate

            reconciled_items.append(BOQRow(
                id=row_id,
                itemCode=target_code,
                pageNo=page_no,
                description=d_desc or matched_master["description"],
                unit=d_unit,
                masterUnit=official_unit,
                quantity=qty,
                draftRate=d_rate,
                officialRate=official_rate,
                draftAmount=draft_amt,
                rectifiedAmount=round(qty * rectified_rate, 2),
                status=status,
                matchPass=matched_pass,
                userDecision="KEEP" if status == "VERIFIED" else None
            ))
        else:
            reconciled_items.append(BOQRow(
                id=row_id,
                itemCode=d_code if d_code else f"NS-{idx+1:02d}",
                pageNo="N/A",
                description=d_desc or "Non-Schedule Item",
                unit=d_unit or "nos",
                masterUnit="N/A",
                quantity=qty,
                draftRate=d_rate,
                officialRate=None,
                draftAmount=draft_amt,
                rectifiedAmount=draft_amt,
                status="NON_SCHEDULE_EXCEPTION",
                matchPass="PASS_4_NS_EXCEPTION",
                userDecision=None
            ))

    return reconciled_items


# ---------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------
@app.get("/")
def root():
    return {"status": "GovBOQ Active", "multi_file_support": True}

@app.post("/api/v1/audit", response_model=List[BOQRow])
async def audit_boq_files(
    standard: str = Form(...),
    master_files: List[UploadFile] = File(...),
    draft_files: List[UploadFile] = File(...)
):
    try:
        master_bytes_list = [await f.read() for f in master_files]
        draft_bytes_list = [await f.read() for f in draft_files]

        master_df = ingest_multiple_files_to_df(master_files, master_bytes_list)
        draft_df = ingest_multiple_files_to_df(draft_files, draft_bytes_list)

        return run_multi_pass_audit(draft_df, master_df)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Audit processing failed: {str(e)}")

@app.post("/api/v1/export")
async def export_reconciled_boq(payload: ExportRequest):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Reconciled BOQ"

    header_fill = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")

    headers = [
        "Item Code", "Page No", "Description of Work", "Unit", "Master Unit", 
        "Quantity", "Draft Rate (₹)", "Official SOR Rate (₹)", "Original Total (₹)", 
        "Rectified Total (₹)", "Audit Status", "Pass Rule"
    ]
    ws.append(headers)
    for col_num in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_num)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

    for item in payload.items:
        if item.status == "NON_SCHEDULE_EXCEPTION" and item.userDecision == "DISCARD":
            continue
        ws.append([
            item.itemCode, item.pageNo, item.description, item.unit, item.masterUnit or "—",
            item.quantity, item.draftRate, item.officialRate if item.officialRate is not None else item.draftRate,
            item.draftAmount, item.rectifiedAmount, item.status, item.matchPass or "MANUAL"
        ])

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="GovBOQ_Reconciled_Audit.xlsx"'}
    )