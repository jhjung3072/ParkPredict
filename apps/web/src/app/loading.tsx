export function WorkspaceLoading() {
  return <main className="workspace-loading" aria-busy="true">
    <strong>ParkPredict</strong><div className="skeleton skeleton-line" />
    <p role="status">주차장 탐색을 준비하고 있습니다.</p>
  </main>;
}

export default WorkspaceLoading;
