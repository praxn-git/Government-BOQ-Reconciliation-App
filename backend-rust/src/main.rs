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
use rusty_tesseract::{Args, Image};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Cursor;
use std::net::SocketAddr;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::process::Command;
use strsim::normalized_damerau_levenshtein;
use tower_http::cors::CorsLayer;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BOQRow {
    pub id: String,
    pub item_code: String,
    pub page_no: String,
    pub description: String,
    pub unit: String,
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

fn normalize_str(s: &str) -> String {
    s.trim()
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn normalize_code(s: &str) -> String {
    s.trim().to_lowercase().replace(' ', "")
}

fn normalize_unit(u: &str) -> String {
    let norm = normalize_str(u);
    match norm.as_str() {
        "cum" | "cu.m" | "cubic metre" | "cubic meter" => "cum".to_string(),
        "sqm" | "sq.m" | "square metre" | "square meter" => "sqm".to_string(),
        "m" | "mtr" | "metre" | "meter" | "rmt" => "metre".to_string(),
        "kg" => "kg".to_string(),
        "nos" | "each" | "no" => "nos".to_string(),
        "quintal" | "qtl" => "qtl".to_string(),
        "tonne" | "mt" => "mt".to_string(),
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

    // Write incoming PDF to a temporary file in /tmp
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

    // Call native Linux pdftotext (ultra-fast, zero crash on DeviceN/CMYK)
    let output = Command::new("pdftotext")
        .arg("-layout")
        .arg(&temp_pdf_path)
        .arg("-") // Stream to stdout
        .output();

    let _ = std::fs::remove_file(&temp_pdf_path);

    let text = match output {
        Ok(out) if out.status.success() => String::from_utf8_lossy(&out.stdout).to_string(),
        _ => {
            eprintln!("⚠️ [PDF Error] pdftotext failed to process the PDF stream.");
            return Vec::new();
        }
    };

    println!(
        "📄 [PDF] Extracted raw text character count: {}",
        text.len()
    );

    let mut entries = Vec::new();
    let code_regex = Regex::new(r"^(SH-)?\d+(\.\d+)+[A-Za-z]?").unwrap();
    let unit_regex = Regex::new(r"(?i)\b(cum|cu\.m|sqm|sq\.m|metre|meter|rmt|mtr|kg|nos|each|tonne|mt|quintal|qtl|job|hour|day|pair|set|litre)\b").unwrap();
    let rate_regex = Regex::new(r"(\d{1,3}(,\d{3})*|\d+)(\.\d{2})?\s*$").unwrap();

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
                        unit,
                        rate,
                    });
                }
            } else {
                current_parent_desc = remainder.to_string();
            }
        }
    }

    println!(
        "✅ [PDF] Successfully extracted {} master DSR items from PDF!",
        entries.len()
    );
    entries
}

fn parse_image_ocr_safe(bytes: &[u8]) -> Vec<Vec<String>> {
    println!("🔍 [OCR] Applying adaptive thresholding on scanned image...");
    let result = catch_unwind(AssertUnwindSafe(|| {
        let raw_img = match image::load_from_memory(bytes) {
            Ok(loaded) => loaded,
            Err(_) => return Vec::new(),
        };

        // 1. Resize to optimal OCR resolution (~2000px max)
        let (w, h) = (raw_img.width(), raw_img.height());
        let resized = if w > 2000 || h > 2000 {
            raw_img.resize(2000, 2000, image::imageops::FilterType::Lanczos3)
        } else {
            raw_img
        };

        // 2. Grayscale & High-Contrast Binarization to strip JPEG compression noise
        let mut gray = resized.to_luma8();
        for pixel in gray.pixels_mut() {
            // High-pass threshold filter: converts paper background to pure white (255)
            // and text ink to crisp black (0)
            if pixel[0] > 140 {
                pixel[0] = 255;
            } else {
                pixel[0] = 0;
            }
        }

        let temp_path = format!(
            "/tmp/boq_ocr_{}.png",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        );

        if gray.save(&temp_path).is_err() {
            return Vec::new();
        }

        let tesseract_img = match Image::from_path(&temp_path) {
            Ok(i) => i,
            Err(_) => {
                let _ = std::fs::remove_file(&temp_path);
                return Vec::new();
            }
        };

        // PSM 4 = Assume single column of variable sizes, or PSM 6 = uniform table
        let args = Args {
            psm: Some(4),
            ..Default::default()
        };

        let raw_text = rusty_tesseract::image_to_string(&tesseract_img, &args).unwrap_or_default();
        let _ = std::fs::remove_file(&temp_path);

        let mut rows = Vec::new();
        for line in raw_text.lines() {
            let trimmed = line.trim();
            // Ignore random 1-2 character garbage lines
            if trimmed.len() >= 6 {
                rows.push(vec![trimmed.to_string()]);
            }
        }
        rows
    }));

    result.unwrap_or_default()
}
fn clean_ocr_description(desc: &str) -> String {
    let cleaned = desc
        .replace(
            ['|', '\\', '/', '_', '~', '!', '@', '[', ']', '{', '}'],
            " ",
        )
        .replace("  ", " ");
    cleaned.trim().to_string()
}

fn extract_draft_entries(raw_rows: &[Vec<String>]) -> Vec<DraftEntry> {
    let mut entries = Vec::new();

    let num_regex = Regex::new(r"(\d{1,3}(,\d{3})*|\d+)(\.\d{1,2})?").unwrap();
    // Matches explicit items like: 5.22, 5.22A, 5.22A.3, 4.1.1, SH-1.1
    let code_regex = Regex::new(r"^(SH-)?\d+(\.\d+)+[A-Za-z]?(\.\d+)?").unwrap();
    let unit_regex = Regex::new(r"(?i)\b(cum|cu\.m|sqm|sq\.m|metre|meter|rmt|mtr|kg|nos|each|tonne|mt|quintal|qtl|job|hour|day|pair|set|litre)\b").unwrap();

    for (_idx, row) in raw_rows.iter().enumerate() {
        if row.is_empty() {
            continue;
        }

        let line = row.join(" ").trim().to_string();
        let lower = line.to_lowercase();

        // 1. Skip Estimate Metadata & Structural Headers
        if lower.contains("estimate")
            || lower.contains("bill of quantities")
            || lower.contains("sub-head")
            || lower.contains("page no")
            || lower.contains("total amount")
            || lower.contains("signature")
            || lower.contains("junior engineer")
            || lower.contains("abstract of cost")
        {
            continue;
        }

        // 2. Skip Measurement Calculation / Dimension Rows (L x B x D formulas)
        if lower.contains("concrete volume")
            || lower.contains("% of")
            || lower.contains("volume =")
            || lower.contains("length")
            || lower.contains("breadth")
            || lower.contains("height")
            || lower.contains("depth")
            || lower.contains("lintel")
            || lower.contains("sunshed")
            || lower.contains("roof")
            || (line.contains('x') && (line.contains('[') || line.contains('(')))
        {
            // Only skip if it does not have an official SOR item code at the start
            if !code_regex.is_match(&line) {
                continue;
            }
        }

        let mut item_code = String::new();
        let mut text_without_code = line.clone();

        if let Some(c_mat) = code_regex.find(&line) {
            item_code = c_mat.as_str().to_string();
            text_without_code = line[c_mat.end()..].trim().to_string();
        }

        let unit = if let Some(u_mat) = unit_regex.find(&text_without_code) {
            u_mat.as_str().to_string()
        } else {
            "nos".to_string()
        };

        let numbers: Vec<f64> = num_regex
            .find_iter(&text_without_code)
            .filter_map(|m| m.as_str().replace(',', "").parse::<f64>().ok())
            .filter(|&n| n > 0.0)
            .collect();

        // If line has no item code AND no rate, it's an inner calculation row (discard)
        if item_code.is_empty() && numbers.len() < 2 {
            continue;
        }

        let (qty, rate) = match numbers.len() {
            0 => (1.0, 0.0),
            1 => (numbers[0], 0.0),
            2 => (numbers[0], numbers[1]),
            _ => (numbers[numbers.len() - 2], numbers[numbers.len() - 1]),
        };

        let amt = (qty * rate * 100.0).round() / 100.0;
        let raw_desc = text_without_code
            .split(&qty.to_string())
            .next()
            .unwrap_or(&text_without_code)
            .trim()
            .to_string();

        let cleaned_desc =
            clean_ocr_description(if raw_desc.len() < 3 { &line } else { &raw_desc });

        // Skip if description has almost no real words
        if cleaned_desc.chars().filter(|c| c.is_alphabetic()).count() < 4 {
            continue;
        }

        entries.push(DraftEntry {
            id: format!("row-{}", entries.len() + 1),
            norm_code: normalize_code(&item_code),
            item_code: if item_code.is_empty() {
                format!("ITEM-{:02}", entries.len() + 1)
            } else {
                item_code
            },
            clean_desc: normalize_str(&cleaned_desc),
            description: cleaned_desc,
            norm_unit: normalize_unit(&unit),
            unit,
            quantity: qty,
            draft_rate: rate,
            draft_amount: amt,
        });
    }

    println!(
        "✅ [Draft] Retained {} primary billable items (filtered sub-measurement lines)",
        entries.len()
    );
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

    let mut master_map: HashMap<String, MasterEntry> = HashMap::new();
    for entry in master_entries {
        if !entry.norm_code.is_empty() {
            master_map.insert(entry.norm_code.clone(), entry.clone());
        }
    }

    draft_entries
        .into_par_iter()
        .map(|draft| {
            let mut matched_master: Option<MasterEntry> = None;
            let mut matched_pass = "PASS_4_NS_EXCEPTION".to_string();

            if !draft.norm_code.is_empty() {
                if let Some(m) = master_map.get(&draft.norm_code) {
                    matched_master = Some(m.clone());
                    matched_pass = "PASS_1_CODE_EXACT".to_string();
                }
            }

            if matched_master.is_none() && !draft.norm_code.is_empty() {
                for m in master_entries {
                    if m.norm_code == draft.norm_code && (m.rate - draft.draft_rate).abs() < 0.01 {
                        matched_master = Some(m.clone());
                        matched_pass = "PASS_2_CODE_RATE_MATCH".to_string();
                        break;
                    }
                }
            }

            if matched_master.is_none() && draft.clean_desc.len() > 6 {
                let mut best_score = 0.0;
                let mut candidate = None;

                for m in master_entries {
                    let score = normalized_damerau_levenshtein(&draft.clean_desc, &m.clean_desc);
                    if score > best_score {
                        best_score = score;
                        candidate = Some(m.clone());
                    }
                }

                if best_score >= 0.70 {
                    matched_master = candidate;
                    matched_pass = format!("PASS_3_FUZZY ({:.0}%)", best_score * 100.0);
                }
            }

            if let Some(m) = matched_master {
                let status = if draft.norm_unit != m.norm_unit {
                    "UNIT_MISMATCH".to_string()
                } else if (m.rate - draft.draft_rate).abs() > 0.01 {
                    "RATE_RECTIFIED".to_string()
                } else {
                    "VERIFIED".to_string()
                };

                let rectified_amt = (draft.quantity * m.rate * 100.0).round() / 100.0;

                BOQRow {
                    id: draft.id,
                    item_code: if draft.item_code.is_empty() {
                        m.item_code
                    } else {
                        draft.item_code
                    },
                    page_no: m.page_no,
                    description: if draft.description.is_empty() {
                        m.description
                    } else {
                        draft.description
                    },
                    unit: draft.unit,
                    master_unit: Some(m.unit),
                    quantity: draft.quantity,
                    draft_rate: draft.draft_rate,
                    official_rate: Some(m.rate),
                    draft_amount: draft.draft_amount,
                    rectified_amount: rectified_amt,
                    status: status.clone(),
                    match_pass: Some(matched_pass),
                    user_decision: if status == "VERIFIED" {
                        Some("KEEP".into())
                    } else {
                        None
                    },
                }
            } else {
                BOQRow {
                    id: draft.id,
                    item_code: if draft.item_code.is_empty() {
                        "NS-ITEM".into()
                    } else {
                        draft.item_code
                    },
                    page_no: "N/A".into(),
                    description: if draft.description.is_empty() {
                        "Non-Schedule Item".into()
                    } else {
                        draft.description
                    },
                    unit: draft.unit,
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
    let mut raw_files: Vec<(String, String, Vec<u8>)> = Vec::new();

    while let Ok(Some(field)) = multipart.next_field().await {
        let name = field.name().unwrap_or_default().to_string();
        let file_name = field.file_name().unwrap_or("unknown").to_string();

        if let Ok(data) = field.bytes().await {
            raw_files.push((name, file_name, data.to_vec()));
        }
    }

    // Offload CPU & C++ OCR workload to dedicated blocking thread pool
    let result = tokio::task::spawn_blocking(move || {
        let mut master_entries: Vec<MasterEntry> = Vec::new();
        let mut all_draft_rows: Vec<Vec<String>> = Vec::new();

        for (name, file_name, data) in raw_files {
            let fname = file_name.to_lowercase();
            if name == "master_file" || name == "master_files" {
                if fname.ends_with(".pdf") {
                    master_entries.extend(parse_full_dsr_pdf_safe(&data));
                } else if fname.ends_with(".xlsx") || fname.ends_with(".xls") {
                    let parsed = parse_excel(&data);
                    for (i, row) in parsed.iter().enumerate() {
                        let code = row.get(0).cloned().unwrap_or_default();
                        let desc = row.get(1).cloned().unwrap_or_default();
                        let unit = row.get(2).cloned().unwrap_or_else(|| "nos".into());
                        let rate = row
                            .get(3)
                            .and_then(|s| s.parse::<f64>().ok())
                            .unwrap_or(0.0);
                        if !code.is_empty() || !desc.is_empty() {
                            master_entries.push(MasterEntry {
                                norm_code: normalize_code(&code),
                                item_code: if code.is_empty() {
                                    format!("SOR-{}", i + 1)
                                } else {
                                    code
                                },
                                page_no: "SOR".into(),
                                clean_desc: normalize_str(&desc),
                                description: desc,
                                norm_unit: normalize_unit(&unit),
                                unit,
                                rate,
                            });
                        }
                    }
                }
            } else if name == "draft_file" || name == "draft_files" {
                if fname.ends_with(".xlsx") || fname.ends_with(".xls") {
                    all_draft_rows.extend(parse_excel(&data));
                } else {
                    all_draft_rows.extend(parse_image_ocr_safe(&data));
                }
            }
        }

        if master_entries.is_empty() {
            return Err((
                StatusCode::BAD_REQUEST,
                "Master schedule returned 0 items.".to_string(),
            ));
        }
        if all_draft_rows.is_empty() {
            return Err((
                StatusCode::BAD_REQUEST,
                "Draft images/files returned 0 items.".to_string(),
            ));
        }

        let draft_entries = extract_draft_entries(&all_draft_rows);
        let reconciled = run_parallel_reconciliation(draft_entries, &master_entries);
        Ok(reconciled)
    })
    .await
    .map_err(|e| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            format!("Worker crashed: {}", e),
        )
    })?;

    match result {
        Ok(data) => Ok(Json(data)),
        Err(err) => Err(err),
    }
}

async fn export_handler(Json(payload): Json<ExportPayload>) -> Response {
    let mut workbook = Workbook::new();
    let worksheet = workbook.add_worksheet();
    let _ = worksheet.set_name("BoQ1");

    // -------------------------------------------------------------
    // Cell Formats matching official NIC/CPWD BoQ templates
    // -------------------------------------------------------------
    let title_fmt = Format::new().set_bold().set_font_size(11);

    let notice_fmt = Format::new()
        .set_bold()
        .set_font_size(9)
        .set_font_color(Color::RGB(0xB91C1C)) // Red warning text (single 0xRRGGBB literal)
        .set_text_wrap();

    let col_type_fmt = Format::new()
        .set_bold()
        .set_font_size(9)
        .set_align(FormatAlign::Center)
        .set_background_color(Color::RGB(0xE2E8F0));

    let header_fmt = Format::new()
        .set_bold()
        .set_font_size(10)
        .set_align(FormatAlign::Center)
        .set_align(FormatAlign::VerticalCenter)
        .set_background_color(Color::RGB(0x0284C7)) // Cyan/Blue government header
        .set_font_color(Color::White)
        .set_border(FormatBorder::Thin)
        .set_text_wrap();

    let num_index_fmt = Format::new()
        .set_bold()
        .set_font_size(9)
        .set_align(FormatAlign::Center)
        .set_background_color(Color::RGB(0xBAE6FD))
        .set_border(FormatBorder::Thin);

    let cell_fmt = Format::new()
        .set_font_size(10)
        .set_border(FormatBorder::Thin)
        .set_align(FormatAlign::VerticalCenter);

    let center_fmt = Format::new()
        .set_font_size(10)
        .set_align(FormatAlign::Center)
        .set_align(FormatAlign::VerticalCenter)
        .set_border(FormatBorder::Thin);

    let currency_fmt = Format::new()
        .set_font_size(10)
        .set_num_format("₹#,##0.00")
        .set_align(FormatAlign::Right)
        .set_align(FormatAlign::VerticalCenter)
        .set_border(FormatBorder::Thin);

    let total_header_fmt = Format::new()
        .set_bold()
        .set_font_size(10)
        .set_background_color(Color::RGB(0xF1F5F9))
        .set_border(FormatBorder::Thin);

    let total_val_fmt = Format::new()
        .set_bold()
        .set_font_size(10)
        .set_num_format("₹#,##0.00")
        .set_background_color(Color::RGB(0xFEF3C7)) // Soft gold highlight
        .set_border(FormatBorder::Thin);

    // -------------------------------------------------------------
    // 1. Administrative Header Block (Rows 0 - 8)
    // -------------------------------------------------------------
    let _ = worksheet.write_with_format(0, 0, "Percentage BoQ", &title_fmt);
    let _ = worksheet.write_with_format(
        1,
        0,
        "Tender Inviting Authority: Executive Engineer, PWD / CPWD Division",
        &title_fmt,
    );
    let _ = worksheet.write_with_format(
        2,
        0,
        "Name of Work: Reconciled Estimate & Rate Schedule Audit Verification",
        &title_fmt,
    );
    let _ = worksheet.write_with_format(3, 0, "Contract No: BOQ-AUDIT-RECONCILED/2026", &title_fmt);
    let _ = worksheet.write_with_format(5, 0, "Bidder Name / Agency :", &title_fmt);

    let _ = worksheet.write_with_format(
        7,
        0,
        "PRICE SCHEDULE\n(Official Government Reconciled Schedule of Rates. Verify item codes and unit measurements against official master SOR)",
        &notice_fmt,
    );

    // -------------------------------------------------------------
    // 2. Data Type Markers & Table Headers (Rows 9 - 11)
    // -------------------------------------------------------------
    let _ = worksheet.write_with_format(9, 0, "NUMBER #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 1, "TEXT #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 2, "TEXT #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 3, "NUMBER #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 4, "TEXT #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 5, "NUMBER", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 6, "NUMBER #", &col_type_fmt);
    let _ = worksheet.write_with_format(9, 7, "TEXT #", &col_type_fmt);

    let headers = [
        "Sl.\nNo.",
        "Item Description",
        "Item Code / Make",
        "Quantity",
        "Units",
        "Estimated Rate (₹)",
        "TOTAL AMOUNT (₹)",
        "Audit Verification Status",
    ];

    for (col, h) in headers.iter().enumerate() {
        let _ = worksheet.write_with_format(10, col as u16, *h, &header_fmt);
        let _ = worksheet.write_with_format(11, col as u16, (col + 1) as u32, &num_index_fmt);
    }

    // Set column widths for readability
    let _ = worksheet.set_column_width(0, 8);
    let _ = worksheet.set_column_width(1, 55);
    let _ = worksheet.set_column_width(2, 18);
    let _ = worksheet.set_column_width(3, 14);
    let _ = worksheet.set_column_width(4, 12);
    let _ = worksheet.set_column_width(5, 18);
    let _ = worksheet.set_column_width(6, 20);
    let _ = worksheet.set_column_width(7, 24);

    // -------------------------------------------------------------
    // 3. Line Items (Starting Row 12)
    // -------------------------------------------------------------
    let mut current_row: u32 = 12;
    let mut total_audited_sum: f64 = 0.0;

    for (idx, item) in payload.items.iter().enumerate() {
        let applicable_rate = item.official_rate.unwrap_or(item.draft_rate);
        let total_amount = (item.quantity * applicable_rate * 100.0).round() / 100.0;
        total_audited_sum += total_amount;

        let _ = worksheet.write_with_format(current_row, 0, (idx + 1) as u32, &center_fmt);
        let _ = worksheet.write_with_format(current_row, 1, &item.description, &cell_fmt);
        let _ = worksheet.write_with_format(current_row, 2, &item.item_code, &center_fmt);
        let _ = worksheet.write_with_format(current_row, 3, item.quantity, &center_fmt);
        let _ = worksheet.write_with_format(current_row, 4, &item.unit, &center_fmt);
        let _ = worksheet.write_with_format(current_row, 5, applicable_rate, &currency_fmt);
        let _ = worksheet.write_with_format(current_row, 6, total_amount, &currency_fmt);
        let _ = worksheet.write_with_format(current_row, 7, &item.status, &center_fmt);

        current_row += 1;
    }

    // -------------------------------------------------------------
    // 4. Totals & Word Value Footer
    // -------------------------------------------------------------
    let _ = worksheet.write_with_format(current_row, 0, "Total in Figures", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 1, "", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 2, "", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 3, "", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 4, "", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 5, "", &total_header_fmt);
    let _ = worksheet.write_with_format(current_row, 6, total_audited_sum, &total_val_fmt);
    let _ = worksheet.write_with_format(current_row, 7, "AUDIT COMPLETE", &total_header_fmt);

    let buffer = workbook.save_to_buffer().unwrap_or_default();

    (
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static(
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                ),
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
        .route(
            "/",
            get(|| async { "GovBOQ Rust Multi-Format Engine Active" }),
        )
        .route("/api/v1/audit", post(audit_handler))
        .route("/api/v1/export", post(export_handler))
        .layer(cors)
        .layer(DefaultBodyLimit::max(250 * 1024 * 1024));

    let addr = SocketAddr::from(([0, 0, 0, 0], 8000));
    println!("🚀 High-Performance Rust Multi-Format Server running on http://127.0.0.1:8000");

    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}
