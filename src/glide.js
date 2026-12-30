// Model a pluck as a sustained pitch plus a shrinking positive excursion.
// Fit in cents relative to the first observation. No tuning targets enter
// the fit. Decline to predict if a straight peg turn explains the data.
export function pluckGlide() {
  /** @type {{t:number, y:number, db:number}[]} */
  const points = [];
  let reference = 0;
  let start = 0;
  let ended = false;
  let prediction = 0;
  let amplitude = 0;
  let decay = 0;

  return (hz, now, level, confidence) => {
    if (ended || !Number.isFinite(level) || confidence < .9 || hz < 55 || hz > 400) {
      ended = true;
      return hz;
    }
    if (!reference) {
      start = now;
      reference = hz;
    }
    const t = now - start;
    const y = 1200*Math.log2(hz/reference);
    if (Math.abs(y)>25 || t>1800) {
      ended = true;
      return hz;
    }
    if (prediction) {
      const remaining = amplitude*Math.exp(-t/decay);
      // Give control back immediately on a bend, new attack or poor fit.
      if (remaining < .25 || Math.abs(y-prediction-remaining) > .65) {
        ended = true;
        return hz;
      }
      // Refine the early estimate while more of the curve is available.
      if (t>480 || points.length>=30) return reference * 2**(prediction/1200);
    }
    if (t>480 || points.length>=30) {
      ended = true;
      return hz;
    }
    points.push({t,y,db:level});
    // Skip the first, partially filled attack window.
    const n = points.length-1;
    if (n<8 || t<190 || points[1].y-y<.75 || points[1].db-level<1) return hz;

    // For each decay time, solve the remaining linear least squares fit.
    let best = Infinity, linear = Infinity, base = 0;
    for (let tau=0; tau<=700; tau+=20) {
      if (tau && tau<100) continue;
      let sx=0,sy=0,sxx=0,sxy=0,syy=0;
      for (let i=1;i<=n;i++) {
        const p=points[i];
        const x=tau ? Math.exp(-p.t/tau) : p.t;
        sx+=x; sy+=p.y; sxx+=x*x; sxy+=x*p.y; syy+=p.y*p.y;
      }
      const slope=(n*sxy-sx*sy)/(n*sxx-sx*sx);
      const intercept=(sy-slope*sx)/n;
      const error=Math.max(0,syy-slope*sxy-intercept*sy);
      if (!tau) linear=error;
      else if (error<best && slope>0) {
        best=error; base=intercept; amplitude=slope; decay=tau;
      }
    }
    // A slow pitch decline with an unrelated amplitude envelope can
    // indicate a peg turn. Require a comparable energy decay time.
    const loss = points[1].db - level;
    const expected = 10*Math.LOG10E*(t-points[1].t)/decay;
    if (loss < .4*expected || loss > 2.5*expected ||
        best>=linear*.35 || best>n*.08**2 || y-base<.45 || y-base>6) {
      if (prediction) ended = true;
      return hz;
    }
    prediction=base;
    return reference * 2**(prediction/1200);
  };
}
