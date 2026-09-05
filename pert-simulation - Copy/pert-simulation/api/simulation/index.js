// Vercel Serverless Function: POST /api/simulation
module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  try {
    const { activities, simulationCount = 1200, requiredDuration } = req.body || {};

    if (!Array.isArray(activities) || activities.length === 0) {
      return res.status(400).json({ error: "Please provide an activities array." });
    }

    // Compute expected times
    const actMap = {};
    activities.forEach(a => {
      const aVal = Number(a.a);
      const mVal = Number(a.m);
      const bVal = Number(a.b);
      const te = (aVal + 4 * mVal + bVal) / 6;
      const variance = Math.pow((bVal - aVal) / 6, 2);
      actMap[a.id] = { ...a, a: aVal, m: mVal, b: bVal, te, variance, preds: a.predecessors || [] };
    });

    // Beta random generator
    function sampleBeta(a, m, b) {
      if (b <= a) return m;
      const alpha = 1 + 4 * ((m - a) / (b - a));
      const beta = 1 + 4 * ((b - m) / (b - a));
      function sampleGamma(k) {
        let sum = 0;
        for (let i = 0; i < Math.floor(k); i++) {
          sum += -Math.log(Math.random() || 1e-10);
        }
        return sum;
      }
      const x = sampleGamma(alpha);
      const y = sampleGamma(beta);
      const ratio = (x + y) === 0 ? 0.5 : x / (x + y);
      return a + ratio * (b - a);
    }

    // Run Monte Carlo simulations
    const count = Math.min(Math.max(Number(simulationCount) || 1200, 10), 10000);
    const results = [];

    // Topological order
    const keys = Object.keys(actMap);

    for (let s = 0; s < count; s++) {
      const efMap = {};
      keys.forEach(k => {
        const item = actMap[k];
        const dur = sampleBeta(item.a, item.m, item.b);
        let maxPredEf = 0;
        item.preds.forEach(p => {
          if (efMap[p] !== undefined && efMap[p] > maxPredEf) {
            maxPredEf = efMap[p];
          }
        });
        efMap[k] = maxPredEf + dur;
      });
      const projectDuration = Math.max(...Object.values(efMap), 0);
      results.push(projectDuration);
    }

    results.sort((a, b) => a - b);
    const sum = results.reduce((acc, v) => acc + v, 0);
    const mean = sum / results.length;
    const min = results[0];
    const max = results[results.length - 1];
    const p10 = results[Math.floor(results.length * 0.1)];
    const p50 = results[Math.floor(results.length * 0.5)];
    const p90 = results[Math.floor(results.length * 0.9)];

    let probability = null;
    if (requiredDuration) {
      const met = results.filter(r => r <= Number(requiredDuration)).length;
      probability = Number(((met / results.length) * 100).toFixed(2));
    }

    return res.status(200).json({
      success: true,
      simulationCount: count,
      stats: { mean: Number(mean.toFixed(2)), min: Number(min.toFixed(2)), max: Number(max.toFixed(2)), p10: Number(p10.toFixed(2)), p50: Number(p50.toFixed(2)), p90: Number(p90.toFixed(2)) },
      probability,
      sampleRuns: results.slice(0, 100)
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
