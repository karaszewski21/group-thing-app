import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { getSDK } from "../../sdk";
import { OwnSceneNewPage } from "./pages/OwnSceneNewPage";
import { TemplateEditPage } from "./pages/TemplateEditPage";
import { TemplateListPage } from "./pages/TemplateListPage";
import "./styles.css";

/** Tells the host which screen is open, so its URL reopens it after a reload. */
function RouteReporter() {
  const { pathname } = useLocation();
  useEffect(() => {
    getSDK()?.thisPlugin.routeChange(pathname);
  }, [pathname]);
  return null;
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

// "/plugins/scenes/" when nginx serves the build, "/" on the dev server.
const basename = import.meta.env.BASE_URL.replace(/\/$/, "") || "/";

createRoot(root).render(
  <StrictMode>
    <BrowserRouter basename={basename}>
      <RouteReporter />
      <div className="tc-plugin">
        <Routes>
          <Route path="/" element={<TemplateListPage />} />
          <Route path="/templates/:id" element={<TemplateEditPage />} />
          <Route path="/mine/new" element={<OwnSceneNewPage />} />
          <Route path="/mine/:id" element={<TemplateEditPage mode="own" />} />
        </Routes>
      </div>
    </BrowserRouter>
  </StrictMode>,
);
