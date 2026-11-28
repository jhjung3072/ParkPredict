import { Layers3, Map, MapPin } from "lucide-react";

export function MapShell() {
  return <section className="map-shell" id="map-panel" aria-labelledby="map-title">
    <header className="panel-heading map-heading"><div><Layers3 size={17} /><h2 id="map-title">지도 작업 영역</h2></div>
      <span className="map-mode"><span aria-hidden="true" />지도 연결 대기</span>
    </header>
    <div className="map-canvas">
      <div className="map-corner corner-nw" aria-hidden="true" /><div className="map-corner corner-ne" aria-hidden="true" />
      <div className="map-corner corner-sw" aria-hidden="true" /><div className="map-corner corner-se" aria-hidden="true" />
      <div className="map-message">
        <div className="map-emblem" aria-hidden="true"><span /><span /><div><Map size={37} strokeWidth={1.25} /></div></div>
        <h3>Kakao 지도 연동 준비 중</h3>
        <p>현재 주차장은 목록에서 검색하고 상세 정보를 확인할 수 있습니다.</p>
      </div>
      <div className="map-caption"><MapPin size={14} /> 지원 좌표계 <span>WGS84</span></div>
    </div>
  </section>;
}
