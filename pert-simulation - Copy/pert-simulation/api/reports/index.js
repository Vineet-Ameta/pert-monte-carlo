// Vercel Serverless Function: POST /api/reports
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed. Use POST." });

  try {
    const { projectName = "PERT Project", activities = [], requiredDuration } = req.body || {};

    if (!Array.isArray(activities) || activities.length === 0) {
      return res.status(400).json({ error: "No activities provided." });
    }

    // Forward pass
    const actMap = {};
    activities.forEach(a => {
      const aVal = Number(a.a) || 0;
      const mVal = Number(a.m) || 0;
      const bVal = Number(a.b) || 0;
      const te = (aVal + 4 * mVal + bVal) / 6;
      const variance = Math.pow((bVal - aVal) / 6, 2);
      actMap[a.id] = { id: a.id, desc: a.description || "", a: aVal, m: mVal, b: bVal, te, variance, preds: a.predecessors || [] };
    });

    const esMap = {}, efMap = {};
    Object.keys(actMap).forEach(k => {
      const item = actMap[k];
      let maxPredEf = 0;
      item.preds.forEach(p => {
        if (efMap[p] !== undefined && efMap[p] > maxPredEf) maxPredEf = efMap[p];
      });
      esMap[k] = maxPredEf;
      efMap[k] = maxPredEf + item.te;
    });

    const projectDuration = Math.max(...Object.values(efMap), 0);

    // Backward pass
    const lsMap = {}, lfMap = {};
    const reversed = Object.keys(actMap).reverse();
    reversed.forEach(k => {
      // Find successors
      const succs = Object.keys(actMap).filter(id => actMap[id].preds.includes(k));
      let minSuccLs = projectDuration;
      if (succs.length > 0) {
        minSuccLs = Math.min(...succs.map(sid => lsMap[sid] !== undefined ? lsMap[sid] : projectDuration));
      }
      lfMap[k] = minSuccLs;
      lsMap[k] = minSuccLs - actMap[k].te;
    });

    // Critical path and slack
    const criticalPath = [];
    let criticalVariance = 0;
    const schedule = Object.keys(actMap).map(k => {
      const item = actMap[k];
      const slack = Math.max(lfMap[k] - efMap[k], 0);
      const isCritical = slack < 0.001;
      if (isCritical) {
        criticalPath.push(k);
        criticalVariance += item.variance;
      }
      return {
        id: k,
        description: item.desc,
        a: item.a,
        m: item.m,
        b: item.b,
        te: Number(item.te.toFixed(2)),
        variance: Number(item.variance.toFixed(2)),
        es: Number(esMap[k].toFixed(2)),
        ef: Number(efMap[k].toFixed(2)),
        ls: Number(lsMap[k].toFixed(2)),
        lf: Number(lfMap[k].toFixed(2)),
        slack: Number(slack.toFixed(2)),
        critical: isCritical
      };
    });

    const sigma = Math.sqrt(criticalVariance);

    return res.status(200).json({
      success: true,
      projectName,
      projectDuration: Number(projectDuration.toFixed(2)),
      variance: Number(criticalVariance.toFixed(2)),
      sigma: Number(sigma.toFixed(2)),
      criticalPath,
      schedule
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
