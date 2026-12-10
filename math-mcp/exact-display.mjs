export const numberText = x => String(Number(x.toFixed(8)));
export const close = (a,b) => Number.isFinite(a) && Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
export const math = expression => "$$"+expression+". $$";
export const frac = (a,b) => "\\frac{"+a+"}{"+b+"}";
export const root = a => "\\sqrt{"+a+"}";
function rational(value) {
  for (let denominator=1;denominator<=200;denominator++) {
    const numerator=Math.round(value*denominator);
    if (numerator>0 && Math.abs(value-numerator/denominator)<1e-9) return [numerator,denominator];
  }
}
export function latexNumber(value) {
  const exact=rational(value);
  return exact && exact[1]>1 ? frac(...exact) : numberText(value);
}
export function latexRadical(squared) {
  const exact=rational(squared);
  if (!exact) return root(numberText(squared));
  const [numerator,denominator]=exact, whole=numerator*denominator;
  if (whole>1e6) return root(latexNumber(squared));
  let outside=Math.floor(Math.sqrt(whole));
  while (outside>1 && whole%(outside**2)) outside--;
  const inside=whole/outside**2;
  if (inside===1) return latexNumber(outside/denominator);
  const coefficient=rational(outside/denominator);
  const above=(coefficient[0]===1?"":coefficient[0])+root(inside);
  return coefficient[1]===1?above:frac(above,coefficient[1]);
}
