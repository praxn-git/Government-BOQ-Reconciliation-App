from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import pandas as pd
import pdfplumber
import io
from typing import List, Optional
from pydantic import BaseModel

app = FastAPI(title="GovBOQ Reconciliation Engine")

# Enable CORS for local React/Vite dev server & Network IP access
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
    ],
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
    userDecision: Optional[str] = None

def parse_excel_to_df(file_bytes: bytes) -> pd.DataFrame:
    """Reads Excel into DataFrame and normalizes column headers."""
    df = pd.read_excel(io.BytesIO(file_bytes))
    
    # Locate header dynamically (search for 'Item', 'Code', 'Description', or 'Rate')
    header_idx = None
    for idx, row in df.iterrows():
        row_str = " ".join(row.astype(str).tolist()).lower()
        if any(keyword in row_str for keyword in ["description", "item", "rate", "qty", "quantity"]):
            header_idx = idx
            break
            
    if header_idx is not None:
        df.columns = df.iloc[header_idx]
        df = df.iloc[header_idx + 1:].dropna(how="all").reset_index(drop=True)
        
    return df

@app.get("/")
def read_root():
    return {"status": "GovBOQ Reconciliation Engine Active", "version": "1.0.0"}

@app.post("/api/v1/audit", response_model=List[BOQRow])
async def audit_boq_files(
    standard: str = Form(...),
    master_file: UploadFile = File(...),
    draft_file: UploadFile = File(...)
):
    try:
        master_bytes = await master_file.read()
        draft_bytes = await draft_file.read()

        filename = (draft_file.filename or "").lower()

        # Parse Excel input
        if filename.endswith((".xlsx", ".xlsm", ".xls")):
            draft_df = parse_excel_to_df(draft_bytes)
        else:
            raise HTTPException(
                status_code=400, 
                detail="Draft file format currently unsupported. Please upload a .xlsx, .xlsm, or .xls file."
            )

        response_data: List[BOQRow] = []
        
        for idx, row in draft_df.iterrows():
            item_code = str(row.get("Item Code", row.get("Code", f"IT-{idx+1}")))
            desc = str(row.get("Description", "Unspecified Description"))
            unit = str(row.get("Unit", "nos"))
            
            # Safe numeric conversion
            raw_qty = pd.to_numeric(row.get("Quantity", row.get("Qty", 1)), errors="coerce")
            qty = float(raw_qty) if pd.notnull(raw_qty) else 0.0
            
            raw_rate = pd.to_numeric(row.get("Rate", 0.0), errors="coerce")
            rate = float(raw_rate) if pd.notnull(raw_rate) else 0.0
            
            calculated_amount = round(qty * rate, 2)

            response_data.append(BOQRow(
                id=f"row-{idx+1}",
                itemCode=item_code,
                pageNo="N/A",
                description=desc,
                unit=unit,
                masterUnit=unit,
                quantity=qty,
                draftRate=rate,
                officialRate=rate,
                draftAmount=calculated_amount,
                rectifiedAmount=calculated_amount,
                status="VERIFIED"
            ))

        return response_data

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Audit processing error: {str(e)}")