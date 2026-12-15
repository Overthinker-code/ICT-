import React, { Suspense, lazy } from "react";
import { RefreshCw } from "lucide-react";
import "./deferred.css";

class PageBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="page-retry" role="alert">
        <strong>这个页面没有打开</strong>
        <span>检查网络后重新加载，或从侧栏返回对话。</span>
        <button type="button" onClick={() => location.reload()}>
          <RefreshCw size={14} />
          重新加载
        </button>
      </section>
    );
  }
}

// Defer only secondary pages. Keep the composer and canvas immediately usable.
function page(load, name, label) {
  const Component = lazy(() => load().then((module) => ({ default: module[name] })));
  return function Deferred(props) {
    return (
      <PageBoundary>
        <Suspense
          fallback={
            <div className="page-placeholder" role="status" aria-label={"正在打开" + label}>
              <strong>{label}</strong>
              <i />
              <i />
              <i />
            </div>
          }
        >
          <Component {...props} />
        </Suspense>
      </PageBoundary>
    );
  };
}
export const Profile = page(() => import("./Personal.jsx"), "Profile", "个人主页");
export const SettingsPage = page(() => import("./WorkspacePages.jsx"), "SettingsPage", "设置");
export const ToolCenter = page(() => import("./WorkspacePages.jsx"), "ToolCenter", "工具中心");
