// Export Manager - implements IExport (FR 18.4).
// Any analytics report as CSV or PDF (pdfkit).
// pdfkit is loaded when a PDF is made, so a problem with it can only affect PDF exports.
const recoveryManager = require("../recovery/recovery.manager");
const hotspotManager = require("../hotspot/hotspot.manager");
const ageingManager = require("../ageing/ageing.manager");
const { badRequest } = require("../../../shared/errors");

// Each report: a title and a function that returns { columns, rows, note }.
const REPORTS = {
    "recovery-weekly": {
        title: "Recovery rate per week",
        build: async params => {
            const data = await recoveryManager.recoveryRate({ ...params, period: "week" });
            return { note: `${data.from} to ${data.to}`, columns: ["Week starting", "Reported", "Recovered", "Recovery rate %", "Median hours to recovery"], rows: data.rows.map(r => [r.period, r.reported, r.recovered, r.recovery_rate, r.median_hours]) };
        }
    },
    "recovery-semester": {
        title: "Recovery rate per semester",
        build: async params => {
            const data = await recoveryManager.recoveryRate({ ...params, period: "semester" });
            return { note: `${data.from} to ${data.to}`, columns: ["Semester", "Reported", "Recovered", "Recovery rate %", "Median hours to recovery"], rows: data.rows.map(r => [r.period, r.reported, r.recovered, r.recovery_rate, r.median_hours]) };
        }
    },
    hotspots: {
        title: "Loss hotspots by building and hour",
        build: async params => {
            const data = await hotspotManager.heatmap(params);
            return { note: `${data.from} to ${data.to}`, columns: ["Building", "Hour", "Losses"], rows: data.cells.map(c => [c.building, `${String(c.hour).padStart(2, "0")}:00`, c.losses]) };
        }
    },
    ageing: {
        title: "Ageing of unclaimed items",
        build: async () => {
            const data = await ageingManager.unclaimedAgeing();
            const oldest = await ageingManager.oldestItems({ n: 20 });
            return {
                note: `${data.total} unclaimed items`,
                columns: ["Age", "Items", "At the desk"],
                rows: data.buckets.map(b => [b.bucket, b.items, b.at_desk]),
                extra: {
                    title: "Oldest unclaimed items",
                    columns: ["Item", "Category", "Days", "Label", "Shelf"],
                    rows: oldest.map(o => [o.item_name, o.category, o.days_unclaimed, o.label_code || "-", o.shelf_location || "-"])
                }
            };
        }
    }
};

function names() {
    return Object.keys(REPORTS);
}

async function build(reportName, params) {
    const report = REPORTS[reportName];

    if (!report) {
        throw badRequest(`Unknown report. Use one of: ${names().join(", ")}.`);
    }

    return { title: report.title, ...(await report.build(params)) };
}

// spreadsheet apps run cells starting with = + - @ as formulas: neutralise them
function csvCell(value) {
    if (value === null || value === undefined) return "";
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text))) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const csvLines = (columns, rows) => [columns, ...rows].map(row => row.map(csvCell).join(","));

// IExport.exportCsv(reportName) -> { fileName, content }
async function exportCsv(reportName, params = {}) {
    const data = await build(reportName, params);
    const lines = [csvCell(data.title), csvCell(data.note), "", ...csvLines(data.columns, data.rows)];

    if (data.extra) {
        lines.push("", csvCell(data.extra.title), ...csvLines(data.extra.columns, data.extra.rows));
    }

    return { fileName: `findit-${reportName}.csv`, content: "﻿" + lines.join("\r\n") };
}

function pdfTable(doc, columns, rows) {
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const colWidth = width / columns.length;

    const drawRow = (cells, bold) => {
        if (doc.y > doc.page.height - doc.page.margins.bottom - 24) doc.addPage();
        const y = doc.y;
        doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9);
        cells.forEach((cell, i) => doc.text(cell === null || cell === undefined ? "-" : String(cell), left + i * colWidth + 4, y + 4, { width: colWidth - 8, lineBreak: false, ellipsis: true }));
        doc.moveTo(left, y + 18).lineTo(left + width, y + 18).strokeColor("#d0d5dd").stroke();
        doc.y = y + 20;
    };

    drawRow(columns, true);
    rows.forEach(row => drawRow(row, false));
    if (!rows.length) doc.font("Helvetica-Oblique").fontSize(9).text("No data for this period.", left, doc.y + 4);
    doc.moveDown();
}

// IExport.exportPdf(reportName) -> { fileName, content: Buffer }
async function exportPdf(reportName, params = {}) {
    const data = await build(reportName, params);
    const PDFDocument = require("pdfkit");
    const doc = new PDFDocument({ size: "A4", margin: 40, info: { Title: `FindIt - ${data.title}` } });
    const chunks = [];
    doc.on("data", chunk => chunks.push(chunk));
    const done = new Promise(resolve => doc.on("end", resolve));

    doc.font("Helvetica-Bold").fontSize(18).fillColor("#101828").text("FindIt - Sherlock Campus");
    doc.font("Helvetica").fontSize(13).fillColor("#344054").text(data.title);
    doc.fontSize(9).fillColor("#667085").text(`${data.note} · generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`);
    doc.moveDown().fillColor("#101828");
    pdfTable(doc, data.columns, data.rows);

    if (data.extra) {
        doc.font("Helvetica-Bold").fontSize(12).text(data.extra.title, doc.page.margins.left);
        doc.moveDown(0.5);
        pdfTable(doc, data.extra.columns, data.extra.rows);
    }

    doc.end();
    await done;

    return { fileName: `findit-${reportName}.pdf`, content: Buffer.concat(chunks) };
}

module.exports = {
    names,
    exportCsv,
    exportPdf
};
