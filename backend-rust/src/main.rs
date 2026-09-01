use axum::{
    extract::{DefaultBodyLimit, Multipart},
    http::{header, HeaderValue, Method, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use calamine::{Reader, Xlsx};
use rayon::prelude::*;
use regex::Regex;
use rust_xlsxwriter::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Cursor;
use std::net::SocketAddr;
use std::process::Command;
use tower_http::cors::CorsLayer;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BOQRow {
    pub id: String,
    pub item_code: String,
    pub page_no: Option<String>,
    pub description: String,
    pub unit: String,
    pub draft_unit: Option<String>,
    pub master_unit: Option<String>,
    pub quantity: f64,
    pub draft_rate: f64,
    pub official_rate: Option<f64>,
    pub draft_amount: f64,
    pub rectified_amount: f64,
    pub status: String,
    pub match_pass: Option<String>,
    pub user_decision: Option<String>,
}

#[derive(Debug, Clone)]
struct MasterEntry {
    item_code: String,
    norm_code: String,
    page_no: String,
    description: String,
    clean_desc: String,
    unit: String,
    norm_unit: String,
    rate: f64,
}

#[derive(Debug, Clone)]
struct DraftEntry {
    id: String,
    item_code: String,
    norm_code: String,
    description: String,
    clean_desc: String,
    unit: String,
    norm_unit: String,
    quantity: f64,
    draft_rate: f64,
    draft_amount: f64,
}

#[derive(Deserialize)]
pub struct ExportPayload {
    pub items: Vec<BOQRow>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OCRDebugLine {
    pub line_number: usize,
    pub raw_text: String,
    pub char_count: usize,
    pub detected_codes: Vec<String>,
    pub detected_numbers: Vec<f64>,
    pub detected_units: Vec<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OCRDebugResponse {
    pub total_raw_lines: usize,
    pub full_raw_text: String,
    pub line_breakdown: Vec<OCRDebugLine>,
}

async fn debug_ocr_handler(
    mut multipart: Multipart,
) -> Result<Json<OCRDebugResponse>, (StatusCode, String)> {
    let mut image_bytes: Vec<u8> = Vec::new();
    let mut file_name = String::from("uploaded_sample.jpg");

    while let Ok(Some(field)) = multipart.next_field().await {
        if let Some(name) = field.file_name() {
            file_name = name.to_string();
        }
        image_bytes = field.bytes().await.unwrap_or_default().to_vec();
        if !image_bytes.is_empty() {
            break;
        }
    }

    if image_bytes.is_empty() {
        return Err((StatusCode::BAD_REQUEST, "No image uploaded.".into()));
    }

    // Process image with Tesseract
    let parsed_rows = parse_image_ocr_safe(&image_bytes, &file_name);

    let num_regex = Regex::new(r"(\d{1,3}(?:,\d{3})*|\d+)(?:\.\d{1,4})?").unwrap();
    let code_regex = Regex::new(r"(?i)\b(?:P-\d+\s+)?(?:Code\s*(?:no\.?)?\s*)?(\d{1,2}\.\d+(\.\d+)*[A-Za-z]?)\b").unwrap();
    let unit_regex = Regex::new(r"(?i)\b(cum|cu\.m|sqm|sq\.m|m2|m3|metre|meter|rmt|mtr|kg|nos|each|tonne|mt|quintal|qtl)\b").unwrap();

    let mut line_breakdown = Vec::new();
    let mut full_text_lines = Vec::new();

    for (idx, row) in parsed_rows.iter().enumerate() {
        let line_str = row.join(" ").trim().to_string();
        full_text_lines.push(line_str.clone());

        let codes: Vec<String> = code_regex
            .find_iter(&line_str)
            .map(|m| m.as_str().to_string())
            .collect();

        let numbers: Vec<f64> = num_regex
            .find_iter(&line_str)
            .filter_map(|m| m.as_str().replace(',', "").parse::<f64>().ok())
            .collect();

        let units: Vec<String> = unit_regex
            .find_iter(&line_str)
            .map(|m| m.as_str().to_string())
            .collect();

        line_breakdown.push(OCRDebugLine {
            line_number: idx + 1,
            char_count: line_str.chars().count(),
            raw_text: line_str,
            detected_codes: codes,
            detected_numbers: numbers,
            detected_units: units,
        });
    }

    Ok(Json(OCRDebugResponse {
        total_raw_lines: line_breakdown.len(),
        full_raw_text: full_text_lines.join("\n"),
        line_breakdown,
    }))
}
fn normalize_str(s: &str) -> String {
    s.trim()
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn normalize_code(s: &str) -> String {
    s.trim()
        .to_lowercase()
        .replace(' ', "")
        .replace('-', "")
        .replace('/', "")
        .replace("code", "")
        .replace("no", "")
        .replace("item", "")
}

fn normalize_unit(u: &str) -> String {
    let norm = normalize_str(u);
    match norm.as_str() {
        "cum" | "cu.m" | "cubic metre" | "cubic meter" | "m3" => "cum".to_string(),
        "sqm" | "sq.m" | "square metre" | "square meter" | "%sqm" | "%sq.m" | "m2" => "sqm".to_string(),
        "m" | "mtr" | "metre" | "meter" | "rmt" => "metre".to_string(),
        "kg" | "kilogram" => "kg".to_string(),
        "nos" | "each" | "no" | "per each" | "number" | "numbers" => "nos".to_string(),
        "quintal" | "qtl" => "qtl".to_string(),
        "tonne" | "mt" | "metric ton" => "mt".to_string(),
        "litre" | "ltr" | "liter" => "litre".to_string(),
        "pair" | "pairs" => "pair".to_string(),
        "set" | "sets" => "set".to_string(),
        _ => norm,
    }
}

fn parse_excel(bytes: &[u8]) -> Vec<Vec<String>> {
    let cursor = Cursor::new(bytes);
    let mut excel: Xlsx<_> = match Xlsx::new(cursor) {
        Ok(e) => e,
        Err(_) => return Vec::new(),
    };

    let sheet_names = excel.sheet_names();
    if sheet_names.is_empty() {
        return Vec::new();
    }

    let mut rows_out = Vec::new();
    if let Ok(range) = excel.worksheet_range(&sheet_names[0]) {
        for row in range.rows() {
            let mut row_cells = Vec::new();
            for cell in row {
                row_cells.push(cell.to_string());
            }
            rows_out.push(row_cells);
        }
    }
    rows_out
}

fn parse_full_dsr_pdf_safe(bytes: &[u8]) -> Vec<MasterEntry> {
    println!("📄 [PDF] Extracting text across full DSR document using poppler core...");

    let temp_pdf_path = format!(
        "/tmp/dsr_master_{}.pdf",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos()
    );

    if std::fs::write(&temp_pdf_path, bytes).is_err() {
        eprintln!("⚠️ [PDF Error] Could not write temporary PDF buffer.");
        return Vec::new();
    }

    let output = Command::new("pdftotext")
        .arg("-layout")
        .arg(&temp_pdf_path)
        .arg("-")
        .output();

    let _ = std::fs::remove_file(&temp_pdf_path);

    let text = match output {
        Ok(out) if out.status.success() => String::from_utf8_lossy(&out.stdout).to_string(),
        _ => {
            eprintln!("⚠️ [PDF Error] pdftotext failed to process the PDF stream.");
            return Vec::new();
        }
    };

    println!("📄 [PDF] Extracted raw text character count: {}", text.len());

    let mut entries = Vec::new();
    let code_regex = Regex::new(r"^(?:SH-)?\d+(\.\d+)+[A-Za-z]?").unwrap();
    let unit_regex = Regex::new(r"(?i)\b(cum|cu\.m|sqm|sq\.m|metre|meter|rmt|mtr|kg|nos|each|tonne|mt|quintal|qtl|job|hour|day|pair|set|litre)\b").unwrap();
    let rate_regex = Regex::new(r"(\d{1,3}(?:,\d{3})*|\d+)(?:\.\d{2})?\s*$").unwrap();

    let mut current_parent_desc = String::new();

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty()
            || trimmed.to_lowercase().contains("schedule of rates")
            || trimmed.to_lowercase().contains("sub-head")
            || trimmed.to_lowercase().contains("page")
        {
            continue;
        }

        if let Some(mat) = code_regex.find(trimmed) {
            let code = mat.as_str().to_string();
            let remainder = trimmed[mat.end()..].trim();

            if let Some(rate_mat) = rate_regex.find(remainder) {
                let rate_str = rate_mat.as_str().replace(',', "");
                let rate = rate_str.parse::<f64>().unwrap_or(0.0);
                let text_before_rate = remainder[..rate_mat.start()].trim();

                let (unit, desc_part) = if let Some(u_mat) = unit_regex.find(text_before_rate) {
                    let u = u_mat.as_str().to_string();
                    let d = format!(
                        "{} {}",
                        &text_before_rate[..u_mat.start()],
                        &text_before_rate[u_mat.end()..]
                    );
                    (u, d)
                } else {
                    ("nos".to_string(), text_before_rate.to_string())
                };

                let full_description = if !current_parent_desc.is_empty() {
                    format!("{} - {}", current_parent_desc, desc_part.trim())
                } else {
                    desc_part.trim().to_string()
                };

                if rate > 0.0 {
                    entries.push(MasterEntry {
                        norm_code: normalize_code(&code),
                        item_code: code,
                        page_no: "DSR-SOR".to_string(),
                        clean_desc: normalize_str(&full_description),
                        description: full_description,
                        norm_unit: normalize_unit(&unit),
                        unit: normalize_unit(&unit),
                        rate,
                    });
                }
            } else {
                current_parent_desc = remainder.to_string();
            }
        }
    }

    println!("✅ [PDF] Successfully extracted {} master DSR items from PDF!", entries.len());
    entries
}

fn clean_ocr_description(desc: &str) -> String {
    let cleaned = desc
        .replace(['|', '\\', '/', '_', '~', '!', '@', '[', ']', '{', '}', ';', '*', '`'], " ")
        .replace("  ", " ");
    cleaned.trim().to_string()
}

fn parse_image_ocr_safe(bytes: &[u8], file_name: &str) -> Vec<Vec<String>> {
    println!("🔍 [OCR] Processing incoming image: '{}' ({} bytes)...", file_name, bytes.len());

    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();

    let ext = if file_name.to_lowercase().ends_with(".png") { "png" } else { "jpg" };
    let temp_img_path = format!("/tmp/boq_img_{}.{}", timestamp, ext);

    if let Ok(img) = image::load_from_memory(bytes) {
        let (w, h) = (img.width(), img.height());
        let processed = if w > 2400 || h > 2400 {
            img.resize(2400, 2400, image::imageops::FilterType::Lanczos3).grayscale()
        } else {
            img.grayscale()
        };

        if ext == "png" {
            let _ = processed.save_with_format(&temp_img_path, image::ImageFormat::Png);
        } else {
            let _ = processed.save_with_format(&temp_img_path, image::ImageFormat::Jpeg);
        }
    } else {
        let _ = std::fs::write(&temp_img_path, bytes);
    }

    let output = Command::new("tesseract")
        .arg(&temp_img_path)
        .arg("stdout")
        .arg("--oem")
        .arg("1")
        .arg("--psm")
        .arg("6")
        .output();

    let mut raw_text = match output {
        Ok(out) if out.status.success() => String::from_utf8_lossy(&out.stdout).to_string(),
        Ok(out) => {
            eprintln!("⚠️ Tesseract PSM 6 non-zero: {}", String::from_utf8_lossy(&out.stderr));
            String::new()
        }
        Err(e) => {
            eprintln!("❌ Failed to execute tesseract binary: {}", e);
            String::new()
        }
    };

    if raw_text.trim().is_empty() {
        println!("🔄 [OCR] Retrying with PSM 3...");
        if let Ok(out) = Command::new("tesseract")
            .arg(&temp_img_path)
            .arg("stdout")
            .arg("--psm")
            .arg("3")
            .output()
        {
            raw_text = String::from_utf8_lossy(&out.stdout).to_string();
        }
    }

    let _ = std::fs::remove_file(&temp_img_path);
    println!("🔍 [OCR Output] Extracted {} characters across {} lines", raw_text.len(), raw_text.lines().count());

    let mut rows = Vec::new();
    for line in raw_text.lines() {
        let trimmed = line.trim();
        if trimmed.len() >= 3 && trimmed.chars().any(|c| c.is_alphanumeric()) {
            rows.push(vec![trimmed.to_string()]);
        }
    }

    rows
}

fn extract_draft_entries(raw_rows: &[Vec<String>]) -> Vec<DraftEntry> {
    let mut entries = Vec::new();

    let num_regex = Regex::new(r"(\d{1,3}(?:,\d{3})*|\d+)(?:\.\d{1,4})?").unwrap();
    // Identifies item headers like "P-91 Code no 2.8", "Code no 4.1.3", "P-107 Code no 5.9", "6.1.1", "5.9.21"
    let header_marker_regex = Regex::new(r"(?i)\b(?:P-\d+\s+)?(?:Code\s*(?:no\.?)?\s*)?(\d{1,2}\.\d{1,3}(?:\.\d{1,3})?[A-Za-z]?)\b").unwrap();
    let sl_marker_regex = Regex::new(r"^(?:Item\s*|Sl\.?\s*(?:No\.?)?\s*)?(\d{1,2})\s+(?:P-\d+|Code|[A-Z])").unwrap();
    let unit_regex = Regex::new(r"(?i)\b(cum|cu\.m|sqm|sq\.m|m2|m3|metre|meter|rmt|mtr|kg|nos|each|tonne|mt|quintal|qtl)\b").unwrap();
    let math_dimension_regex = Regex::new(r"(?i)(\d+\.?\d*\s*[x*×]\s*\d+\.?\d*)|(=\s*-?\d+\.?\d*)").unwrap();

    let mut pending_desc_parts: Vec<String> = Vec::new();
    let mut active_code = String::new();

    for row in raw_rows {
        if row.is_empty() {
            continue;
        }

        // -------------------------------------------------------------
        // Case A: Structured Spreadsheet Data (.xlsx / .xls)
        // -------------------------------------------------------------
        if row.len() >= 4 {
            let raw_code = row.get(0).cloned().unwrap_or_default().trim().to_string();
            let raw_desc = row.get(1).cloned().unwrap_or_default().trim().to_string();
            let raw_unit = row.get(2).cloned().unwrap_or_else(|| "nos".into()).trim().to_string();
            let qty = row.get(3).and_then(|s| s.replace(',', "").parse::<f64>().ok()).unwrap_or(0.0);
            let rate = row.get(4).and_then(|s| s.replace(',', "").parse::<f64>().ok()).unwrap_or(0.0);
            let amt = (qty * rate * 100.0).round() / 100.0;

            if (!raw_code.is_empty() || !raw_desc.is_empty()) && (qty > 0.0 || rate > 0.0) {
                entries.push(DraftEntry {
                    id: format!("draft-{}", entries.len() + 1),
                    norm_code: normalize_code(&raw_code),
                    item_code: if raw_code.is_empty() { format!("ITEM-{:02}", entries.len() + 1) } else { raw_code },
                    clean_desc: normalize_str(&raw_desc),
                    description: raw_desc,
                    norm_unit: normalize_unit(&raw_unit),
                    unit: normalize_unit(&raw_unit),
                    quantity: qty,
                    draft_rate: rate,
                    draft_amount: amt,
                });
                continue;
            }
        }

        // -------------------------------------------------------------
        // Case B: OCR Scanned Documents / Photos
        // -------------------------------------------------------------
        let line = row.join(" ").trim().to_string();
        if line.is_empty() {
            continue;
        }

        let lower = line.to_lowercase();

        // 1. Discard non-English header noise & government logos
        if lower.contains("description of item")
            || lower.contains("estimate of work")
            || lower.contains("rate withinclu")
            || lower.contains("cost index")
            || lower.contains("bill of quantities")
            || lower.contains("tender inviting")
            || lower.contains("page no")
            || lower.contains("total amount")
            || lower.contains("oac set")
            || lower.starts_with("---")
            || lower.starts_with("::")
        {
            continue;
        }

        // 2. CRITICAL RESET: If a new Item Header line is detected (e.g. "P-91 Code no 2.8" or "7 P-105 Code no 5.3")
        // Wipe old buffer so OCR noise from previous sections cannot leak into this item
        let is_new_header = (lower.contains("code no") || lower.contains("code") || lower.starts_with("p-") || sl_marker_regex.is_match(&line))
            && header_marker_regex.is_match(&line);

        if is_new_header {
            if let Some(caps) = header_marker_regex.captures(&line) {
                if let Some(c) = caps.get(1) {
                    let code_str = c.as_str().trim();
                    if code_str.contains('.') {
                        active_code = code_str.to_string();
                        pending_desc_parts.clear(); // Fresh start for this item
                    }
                }
            }
        }

        // 3. Skip pure dimension calculation rows (e.g. "Side 6 x 6.150 x 0.150 = 5.540")
        if math_dimension_regex.is_match(&line) && !unit_regex.is_match(&line) {
            continue;
        }

        // 4. Check for Summary Row: MUST contain a Unit AND valid Numbers
        let unit_mat = unit_regex.find(&line);
        let numbers: Vec<f64> = num_regex
            .find_iter(&line)
            .filter_map(|m| m.as_str().replace(',', "").parse::<f64>().ok())
            .filter(|&n| n > 0.0)
            .collect();

        if let Some(u) = unit_mat {
            if !numbers.is_empty() {
                let unit_str = u.as_str();

                let (qty, rate, amt) = match numbers.len() {
                    1 => (numbers[0], 0.0, 0.0),
                    2 => (numbers[0], numbers[1], (numbers[0] * numbers[1] * 100.0).round() / 100.0),
                    _ => {
                        let q = numbers[0];
                        let r = numbers[numbers.len() - 2];
                        let a = numbers[numbers.len() - 1];
                        (q, r, a)
                    }
                };

                let line_desc_clean = clean_ocr_description(&line.replace(unit_str, ""));
                if line_desc_clean.len() > 3 {
                    pending_desc_parts.push(line_desc_clean);
                }

                let full_desc = pending_desc_parts.join(" ");

                // Valid items must have quantity > 0 and a recognized code or spec text
                if qty > 0.0 && (!active_code.is_empty() || full_desc.len() >= 6) {
                    let final_code = if !active_code.is_empty() {
                        active_code.clone()
                    } else {
                        format!("ITEM-{:02}", entries.len() + 1)
                    };

                    entries.push(DraftEntry {
                        id: format!("draft-{}", entries.len() + 1),
                        norm_code: normalize_code(&final_code),
                        item_code: final_code,
                        clean_desc: normalize_str(&full_desc),
                        description: full_desc.trim().to_string(),
                        norm_unit: normalize_unit(unit_str),
                        unit: normalize_unit(unit_str),
                        quantity: qty,
                        draft_rate: rate,
                        draft_amount: amt,
                    });
                }

                pending_desc_parts.clear();
                active_code.clear();
                continue;
            }
        }

        // 5. Accumulate specification text for the active item
        let cleaned = clean_ocr_description(&line);
        let letter_count = cleaned.chars().filter(|c| c.is_alphabetic()).count();
        if letter_count >= 4 && !math_dimension_regex.is_match(&line) {
            pending_desc_parts.push(cleaned);
        }
    }

    println!("✅ [Draft Extraction] Extracted {} authentic line items", entries.len());
    entries
}

fn extract_master_entries(raw_rows: &[Vec<String>]) -> Vec<MasterEntry> {
    let mut entries = Vec::new();
    let code_regex = Regex::new(r"^(?:SH-)?\d+(\.\d+)+[A-Za-z]?").unwrap();

    for row in raw_rows {
        if row.is_empty() {
            continue;
        }

        let mut code = String::new();
        let mut desc = String::new();
        let mut unit = "nos".to_string();
        let mut rate = 0.0;

        if row.len() >= 4 {
            code = row[0].trim().to_string();
            desc = row[1].trim().to_string();
            unit = row[2].trim().to_string();
            rate = row[3].replace(',', "").parse::<f64>().unwrap_or(0.0);
        } else {
            for cell in row {
                let trimmed = cell.trim();
                if code.is_empty() && code_regex.is_match(trimmed) {
                    code = trimmed.to_string();
                } else if let Ok(val) = trimmed.replace(',', "").parse::<f64>() {
                    if val > 0.0 && rate == 0.0 {
                        rate = val;
                    }
                } else if trimmed.len() > desc.len() {
                    desc = trimmed.to_string();
                }
            }
        }

        if !code.is_empty() || (!desc.is_empty() && rate > 0.0) {
            entries.push(MasterEntry {
                norm_code: normalize_code(&code),
                item_code: if code.is_empty() {
                    format!("SOR-{}", entries.len() + 1)
                } else {
                    code
                },
                page_no: "DSR-SOR".to_string(),
                clean_desc: normalize_str(&desc),
                description: desc,
                norm_unit: normalize_unit(&unit),
                unit: normalize_unit(&unit),
                rate,
            });
        }
    }

    println!("✅ [Master] Loaded {} master schedule items", entries.len());
    entries
}

fn run_parallel_reconciliation(
    draft_entries: Vec<DraftEntry>,
    master_entries: &[MasterEntry],
) -> Vec<BOQRow> {
    println!(
        "⚡ [Reconciliation] Auditing {} draft rows against {} master schedule items...",
        draft_entries.len(),
        master_entries.len()
    );

    let mut master_map: HashMap<String, &MasterEntry> = HashMap::new();
    for entry in master_entries {
        if !entry.norm_code.is_empty() {
            master_map.insert(entry.norm_code.clone(), entry);
        }
    }

    draft_entries
        .into_par_iter()
        .map(|draft| {
            let mut matched_master: Option<&MasterEntry> = None;
            let mut matched_pass = "PASS_4_NS_EXCEPTION".to_string();

            // Pass 1: Exact Item Code Match via HashMap (O(1))
            if !draft.norm_code.is_empty() {
                if let Some(&m) = master_map.get(&draft.norm_code) {
                    matched_master = Some(m);
                    matched_pass = "PASS_1_CODE_EXACT".to_string();
                }
            }

            // Pass 2: Fuzzy Description Match (Jaro-Winkler >= 0.70)
            if matched_master.is_none() && draft.clean_desc.len() >= 6 {
                let mut best_score = 0.0;
                let mut candidate: Option<&MasterEntry> = None;

                for m in master_entries {
                    if m.clean_desc.is_empty() {
                        continue;
                    }
                    let score = strsim::jaro_winkler(&draft.clean_desc, &m.clean_desc);
                    if score > best_score {
                        best_score = score;
                        candidate = Some(m);
                    }
                }

                if best_score >= 0.70 {
                    matched_master = candidate;
                    matched_pass = format!("PASS_2_FUZZY ({:.0}%)", best_score * 100.0);
                }
            }

            // Construct Final Reconciled Row
            if let Some(m) = matched_master {
                let canonical_unit = normalize_unit(&m.unit);
                let had_unit_diff = draft.norm_unit != canonical_unit;
                let had_rate_diff = (m.rate - draft.draft_rate).abs() > 0.01;

                let status = if had_unit_diff && had_rate_diff {
                    "RATE_AND_UNIT_RECTIFIED".to_string()
                } else if had_unit_diff {
                    "UNIT_RECTIFIED".to_string()
                } else if had_rate_diff {
                    "RATE_RECTIFIED".to_string()
                } else {
                    "VERIFIED".to_string()
                };

                let official_rate = m.rate;
                let rectified_amt = (draft.quantity * official_rate * 100.0).round() / 100.0;

                BOQRow {
                    id: draft.id,
                    item_code: m.item_code.clone(),
                    page_no: Some(m.page_no.clone()),
                    // Crucial: Use the official Master SOR clean description!
                    description: m.description.clone(),
                    unit: canonical_unit.clone(),
                    draft_unit: if had_unit_diff { Some(draft.unit.clone()) } else { None },
                    master_unit: Some(canonical_unit),
                    quantity: draft.quantity,
                    draft_rate: draft.draft_rate,
                    official_rate: Some(official_rate),
                    draft_amount: draft.draft_amount,
                    rectified_amount: rectified_amt,
                    status: status.clone(),
                    match_pass: Some(matched_pass),
                    user_decision: Some("KEEP".into()),
                }
            } else {
                // Pass 4: Non-Schedule Item
                BOQRow {
                    id: draft.id,
                    item_code: if draft.item_code.is_empty() {
                        "ITEM-01".into()
                    } else {
                        draft.item_code
                    },
                    page_no: Some("N/A".into()),
                    description: if draft.description.is_empty() {
                        "Non-Schedule Line Item".into()
                    } else {
                        draft.description
                    },
                    unit: draft.unit,
                    draft_unit: None,
                    master_unit: None,
                    quantity: draft.quantity,
                    draft_rate: draft.draft_rate,
                    official_rate: None,
                    draft_amount: draft.draft_amount,
                    rectified_amount: draft.draft_amount,
                    status: "NON_SCHEDULE_EXCEPTION".into(),
                    match_pass: Some("PASS_4_NS_EXCEPTION".into()),
                    user_decision: None,
                }
            }
        })
        .collect()
}

async fn audit_handler(
    mut multipart: Multipart,
) -> Result<Json<Vec<BOQRow>>, (StatusCode, String)> {
    let mut master_raw: Vec<MasterEntry> = Vec::new();
    let mut draft_raw: Vec<DraftEntry> = Vec::new();

    println!("--- 🚀 Processing Audit Multi-part Request ---");

    while let Ok(Some(field)) = multipart.next_field().await {
        let field_name = field.name().unwrap_or_default().to_string();
        let file_name = field.file_name().unwrap_or_default().to_string();
        let data = field.bytes().await.unwrap_or_default();

        if data.is_empty() {
            continue;
        }

        let fname_lower = file_name.to_lowercase();
        let field_lower = field_name.to_lowercase();

        println!("📦 Field: '{}' | File: '{}' | Size: {} bytes", field_name, file_name, data.len());

        if field_lower.contains("master") {
            if fname_lower.ends_with(".pdf") {
                let items = parse_full_dsr_pdf_safe(&data);
                println!("📘 Loaded {} master items from PDF", items.len());
                master_raw.extend(items);
            } else if fname_lower.ends_with(".xlsx") || fname_lower.ends_with(".xls") {
                let parsed = parse_excel(&data);
                let items = extract_master_entries(&parsed);
                println!("📗 Loaded {} master items from Excel", items.len());
                master_raw.extend(items);
            }
        } else if field_lower.contains("draft") {
            if fname_lower.ends_with(".xlsx") || fname_lower.ends_with(".xls") {
                let parsed = parse_excel(&data);
                let items = extract_draft_entries(&parsed);
                println!("📗 Loaded {} draft items from Excel", items.len());
                draft_raw.extend(items);
            } else if fname_lower.ends_with(".pdf") {
                let items = parse_full_dsr_pdf_safe(&data);
                let rows: Vec<Vec<String>> = items
                    .into_iter()
                    .map(|e| vec![e.item_code, e.description, e.unit, e.rate.to_string()])
                    .collect();
                let draft_items = extract_draft_entries(&rows);
                println!("📘 Loaded {} draft items from PDF", draft_items.len());
                draft_raw.extend(draft_items);
            } else {
                let rows = parse_image_ocr_safe(&data, &file_name);
                let items = extract_draft_entries(&rows);
                println!("📋 Extracted {} draft items from image", items.len());
                draft_raw.extend(items);
            }
        }
    }

    if master_raw.is_empty() {
        return Err((StatusCode::BAD_REQUEST, "Master schedule returned 0 items.".to_string()));
    }
    if draft_raw.is_empty() {
        return Err((StatusCode::BAD_REQUEST, "Draft images/files returned 0 items. Ensure image is clear and contains quantity/unit values.".to_string()));
    }

    let reconciled = run_parallel_reconciliation(draft_raw, &master_raw);
    println!("✅ Audit complete: {} reconciled items returned", reconciled.len());

    Ok(Json(reconciled))
}

fn number_to_indian_words(num: f64) -> String {
    let int_part = num.round() as u64;
    if int_part == 0 {
        return "INR Zero Only".to_string();
    }

    fn convert_below_thousand(n: u64) -> String {
        let units = [
            "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
            "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
            "Seventeen", "Eighteen", "Nineteen",
        ];
        let tens = [
            "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
        ];

        let mut res = String::new();
        let hundred = n / 100;
        let rem = n % 100;

        if hundred > 0 {
            res.push_str(units[hundred as usize]);
            res.push_str(" Hundred ");
        }

        if rem > 0 {
            if rem < 20 {
                res.push_str(units[rem as usize]);
            } else {
                res.push_str(tens[(rem / 10) as usize]);
                if rem % 10 > 0 {
                    res.push(' ');
                    res.push_str(units[(rem % 10) as usize]);
                }
            }
        }
        res.trim().to_string()
    }

    let mut n = int_part;
    let mut parts = Vec::new();

    let crore = n / 10_000_000;
    n %= 10_000_000;
    if crore > 0 {
        parts.push(format!("{} Crore", convert_below_thousand(crore)));
    }

    let lakh = n / 100_000;
    n %= 100_000;
    if lakh > 0 {
        parts.push(format!("{} Lakh", convert_below_thousand(lakh)));
    }

    let thousand = n / 1_000;
    n %= 1_000;
    if thousand > 0 {
        parts.push(format!("{} Thousand", convert_below_thousand(thousand)));
    }

    if n > 0 {
        parts.push(convert_below_thousand(n));
    }

    format!("INR {} Only", parts.join(" "))
}

async fn export_handler(Json(payload): Json<ExportPayload>) -> Response {
    let mut workbook = Workbook::new();
    let worksheet = workbook.add_worksheet();
    let _ = worksheet.set_name("BoQ1");

    worksheet.set_paper_size(9);
    worksheet.set_portrait();
    worksheet.set_print_fit_to_pages(1, 0);
    worksheet.set_margins(0.4, 0.4, 0.6, 0.6, 0.3, 0.3);
    worksheet.set_header("&C&10&\"Calibri,Bold\"GOVERNMENT RECONCILED SCHEDULE OF RATES (BOQ)");
    worksheet.set_footer("&L&8Confidential Official Tender Document&R&8Page &P of &N");
    let _ = worksheet.set_repeat_rows(9, 11);

    let title_fmt = Format::new().set_bold().set_font_size(10);
    let portal_meta_fmt = Format::new().set_font_size(9).set_font_color(Color::RGB(0x64748B));
    let notice_fmt = Format::new().set_bold().set_font_size(9).set_font_color(Color::RGB(0xB91C1C)).set_text_wrap();
    let col_type_fmt = Format::new().set_bold().set_font_size(9).set_align(FormatAlign::Center).set_background_color(Color::RGB(0xE2E8F0)).set_border(FormatBorder::Thin);
    let header_fmt = Format::new().set_bold().set_font_size(10).set_align(FormatAlign::Center).set_align(FormatAlign::VerticalCenter).set_background_color(Color::RGB(0x0284C7)).set_font_color(Color::White).set_border(FormatBorder::Thin).set_text_wrap();
    let num_index_fmt = Format::new().set_bold().set_font_size(9).set_align(FormatAlign::Center).set_background_color(Color::RGB(0xBAE6FD)).set_border(FormatBorder::Thin);
    let cell_fmt = Format::new().set_font_size(10).set_border(FormatBorder::Thin).set_align(FormatAlign::VerticalCenter).set_text_wrap();
    let center_fmt = Format::new().set_font_size(10).set_align(FormatAlign::Center).set_align(FormatAlign::VerticalCenter).set_border(FormatBorder::Thin);
    let currency_fmt = Format::new().set_font_size(10).set_num_format("0.00").set_align(FormatAlign::Right).set_align(FormatAlign::VerticalCenter).set_border(FormatBorder::Thin);
    let total_header_fmt = Format::new().set_bold().set_font_size(10).set_background_color(Color::RGB(0xF1F5F9)).set_border(FormatBorder::Thin);
    let total_val_fmt = Format::new().set_bold().set_font_size(11).set_font_color(Color::RGB(0xB91C1C)).set_num_format("0.00").set_background_color(Color::RGB(0xFEF3C7)).set_border(FormatBorder::Thin);

    let _ = worksheet.write_with_format(0, 0, "Percentage BoQ", &title_fmt);
    let _ = worksheet.write_with_format(1, 0, "BoQ_Ver3.0", &portal_meta_fmt);
    let _ = worksheet.write_with_format(1, 1, "Percentage", &portal_meta_fmt);
    let _ = worksheet.write_with_format(1, 2, "Normal", &portal_meta_fmt);
    let _ = worksheet.write_with_format(1, 3, "INR Only", &portal_meta_fmt);
    let _ = worksheet.write_with_format(1, 4, "INR", &portal_meta_fmt);
    let _ = worksheet.write_with_format(2, 0, "Select, At Par, Excess (+), Less (-)", &portal_meta_fmt);
    let _ = worksheet.write_with_format(3, 0, "Tender Inviting Authority: Executive Engineer, PWD / CPWD Division", &title_fmt);
    let _ = worksheet.write_with_format(4, 0, "Name of Work: Reconciled Official Schedule of Rates Audit", &title_fmt);
    let _ = worksheet.write_with_format(5, 0, "Contract No: WBPWD/CPWD/RECONCILED/2026", &title_fmt);
    let _ = worksheet.write_with_format(7, 0, "Bidder Name :", &title_fmt);

    let _ = worksheet.write_with_format(
        8,
        0,
        "PRICE SCHEDULE\n(This BOQ template must not be modified/replaced by the bidder and the same should be uploaded after filling the relevent columns, else the bidder is liable to be rejected for this tender. Bidders are allowed to enter the Bidder Name and Values only )",
        &notice_fmt,
    );

    let _ = worksheet.write_with_format(9, 0, "NUMBER #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 1, "TEXT #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 2, "TEXT #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 3, "NUMBER #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 4, "TEXT #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 5, "NUMBER", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 52, "NUMBER #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 53, "NUMBER #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 54, "TEXT #", &col_type_fmt);

    let visible_headers = [
        (0, "Sl.\nNo.", 1),
        (1, "Item Description", 2),
        (2, "Item Code / Make", 3),
        (3, "Quantity", 4),
        (4, "Units", 5),
        (5, "Estimated Rate", 6),
        (52, "TOTAL AMOUNT\nIncluding All Taxes", 53),
        (53, "TOTAL AMOUNT\nWith Taxes", 54),
        (54, "TOTAL AMOUNT\nIn Words", 55),
    ];

    for &(col, h_text, col_idx) in &visible_headers {
        let _ = worksheet.write_with_format(10, col, h_text, &header_fmt);
        let _ = worksheet.write_with_format(11, col, col_idx as u32, &num_index_fmt);
    }

    let _ = worksheet.set_column_width(0, 8);
    let _ = worksheet.set_column_width(1, 58);
    let _ = worksheet.set_column_width(2, 16);
    let _ = worksheet.set_column_width(3, 12);
    let _ = worksheet.set_column_width(4, 10);
    let _ = worksheet.set_column_width(5, 16);
    let _ = worksheet.set_column_width(52, 22);
    let _ = worksheet.set_column_width(53, 22);
    let _ = worksheet.set_column_width(54, 45);

    for c in 6..=51 {
        let _ = worksheet.set_column_hidden(c);
    }

    let mut current_row: u32 = 12;
    let start_row_excel = 13;

    for (idx, item) in payload.items.iter().enumerate() {
        let excel_r = current_row + 1;
        let applicable_rate = item.official_rate.unwrap_or(item.draft_rate);
        let total_val = (item.quantity * applicable_rate * 100.0).round() / 100.0;

        let _ = worksheet.write_with_format(current_row, 0, (idx + 1) as u32, &center_fmt);
        let _ = worksheet.write_with_format(current_row, 1, &item.description, &cell_fmt);
        let _ = worksheet.write_with_format(current_row, 2, &item.item_code, &center_fmt);
        let _ = worksheet.write_number_with_format(current_row, 3, item.quantity, &center_fmt);
        let _ = worksheet.write_with_format(current_row, 4, &item.unit, &center_fmt);
        let _ = worksheet.write_number_with_format(current_row, 5, applicable_rate, &currency_fmt);

        let formula = format!("=ROUND(D{}*F{}, 2)", excel_r, excel_r);
        let _ = worksheet.write_formula_with_format(current_row, 52, formula.as_str(), &currency_fmt);

        let formula_bb = format!("=BA{}", excel_r);
        let _ = worksheet.write_formula_with_format(current_row, 53, formula_bb.as_str(), &currency_fmt);

        let words = number_to_indian_words(total_val);
        let _ = worksheet.write_with_format(current_row, 54, words, &cell_fmt);

        current_row += 1;
    }

    let end_row_excel = current_row;

    let _ = worksheet.write_with_format(current_row, 0, "Total in Figures", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 1, "", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 2, "", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 3, "", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 4, "", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 5, "", &total_header_fmt);

    let sum_formula = format!("=SUM(BA{}:BA{})", start_row_excel, end_row_excel);
    let _ = worksheet.write_formula_with_format(current_row, 52, sum_formula.as_str(), &total_val_fmt);

    let sum_formula_bb = format!("=SUM(BB{}:BB{})", start_row_excel, end_row_excel);
    let _ = worksheet.write_formula_with_format(current_row, 53, sum_formula_bb.as_str(), &total_val_fmt);
    let _ = worksheet.write_with_format(current_row, 54, "", &total_header_fmt);

    let buffer = workbook.save_to_buffer().unwrap_or_default();

    (
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
            ),
            (
                header::CONTENT_DISPOSITION,
                HeaderValue::from_static("attachment; filename=\"GovBOQ_Reconciled_Audit.xlsx\""),
            ),
        ],
        buffer,
    )
        .into_response()
}

#[tokio::main]
async fn main() {
    let cors = CorsLayer::new()
        .allow_origin(tower_http::cors::Any)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers(tower_http::cors::Any);

    let app = Router::new()
        .route("/", get(|| async { "GovBOQ Rust Multi-Format Engine Active" }))
        .route("/api/v1/audit", post(audit_handler))
        .route("/api/v1/export", post(export_handler))
        .route("/api/v1/debug-ocr", post(debug_ocr_handler)) // added this line
        .layer(cors)
        .layer(DefaultBodyLimit::max(250 * 1024 * 1024));

    let addr = SocketAddr::from(([0, 0, 0, 0], 8000));
    println!("🚀 High-Performance Rust Multi-Format Server running on http://127.0.0.1:8000");

    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}