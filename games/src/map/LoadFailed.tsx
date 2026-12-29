export function LoadFailed() {
  return (
    <div className="failed" role="alert">
      <h2>המפה לא נטענה</h2>
      <p>בדקו את החיבור לאינטרנט, או נסו דפדפן שתומך בתלת־ממד.</p>
      <button className="primary" onClick={() => location.reload()}>
        נסו שוב
      </button>
    </div>
  )
}
