import { Suspense } from "react";
import { Workspace } from "@/widgets/parking-explorer/workspace";
import { WorkspaceLoading } from "./loading";

export default function Home() {
  return <Suspense fallback={<WorkspaceLoading />}><Workspace /></Suspense>;
}
