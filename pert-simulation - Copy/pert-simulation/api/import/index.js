// Vercel Serverless Function: POST /api/import
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed. Use POST." });

  try {
    const { activities = [] } = req.body || {};

    if (!Array.isArray(activities) || activities.length === 0) {
      return res.status(400).json({ error: "Empty activities payload." });
    }

    const errors = [];
    const names = activities.map(a => String(a.id || "").trim().toUpperCase());
    const nameSet = new Set();

    activities.forEach((act, idx) => {
      const rowNum = idx + 1;
      const id = String(act.id || "").trim();
      if (!id) errors.push(`Row ${rowNum}: Missing activity ID`);
      if (nameSet.has(id.toUpperCase())) errors.push(`Row ${rowNum}: Duplicate activity ID '${id}'`);
      nameSet.add(id.toUpperCase());

      const a = Number(act.a);
      const m = Number(act.m);
      const b = Number(act.b);

      if (isNaN(a) || isNaN(m) || isNaN(b)) {
        errors.push(`Row ${rowNum} (${id}): Durations must be numeric`);
      } else {
        if (a < 0) errors.push(`Row ${rowNum} (${id}): Optimistic time 'a' must be >= 0`);
        if (!(a <= m && m <= b)) errors.push(`Row ${rowNum} (${id}): Must satisfy a <= m <= b`);
      }

      (act.predecessors || []).forEach(p => {
        if (p && !names.includes(p.trim().toUpperCase())) {
          errors.push(`Row ${rowNum} (${id}): Predecessor '${p}' does not exist`);
        }
        if (p && p.trim().toUpperCase() === id.toUpperCase()) {
          errors.push(`Row ${rowNum} (${id}): Self-referencing predecessor not allowed`);
        }
      });
    });

    if (errors.length > 0) {
      return res.status(422).json({ success: false, valid: false, errors });
    }

    return res.status(200).json({
      success: true,
      valid: true,
      count: activities.length,
      activities
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
