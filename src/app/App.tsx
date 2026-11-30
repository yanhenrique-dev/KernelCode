import { Suspense } from "react";

import { Workspace, type AppProps } from "./shell/Workspace";

export default function App(props: AppProps) {
  return (
    <Suspense fallback={null}>
      <Workspace {...props} />
    </Suspense>
  );
}
