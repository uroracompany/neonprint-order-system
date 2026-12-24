// index.html already draws this spinner, with its styles, while the app starts.
const firstSpin = document.querySelector(".boot")?.getAnimations?.({ subtree: true })[0];

// Takes the first spinner's clock, so the circle does not jump when React replaces it.
function keepTurning(element) {
  const spin = element?.getAnimations?.({ subtree: true })[0];
  if (spin && firstSpin?.startTime != null) spin.startTime = firstSpin.startTime;
}

export default function PageLoader() {
  return <div ref={keepTurning} className="boot" role="status" aria-label="Cargando" />;
}
