import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { WorkspaceSidebarChrome } from "../src/features/layout/workspace/WorkspaceSidebarChrome";
import { workspaceRailColors } from "../src/features/layout/workspace/android-workspace-navigation-colors";
import { WorkspaceContextRail } from "../src/features/layout/workspace/WorkspaceContextRail";
import { useSidebarResizeMask } from "../src/features/layout/sidebar-resize-preview";
import {
  SIDEBAR_SESSION_ROW_STYLE,
  SIDEBAR_SESSION_TITLE_STYLE,
} from "../src/features/threads/sidebar-row-style";
import {
  resizedSidebarWidth,
  SIDEBAR_RAIL_WIDTH,
  SIDEBAR_SNAP_WIDTH,
  shouldSnapSidebar,
} from "../src/features/layout/sidebar-width";
import themeVariables from "../generated-uniwind-default-theme-variables.json";
import "./review.css";

const sessions = [
  {
    group: "Lynxus Pro",
    id: "sidebar",
    title: "安卓端合并工具栏与 Session 列表",
    time: "刚刚",
    initials: "LP",
  },
  {
    group: "Lynxus Pro",
    id: "messages",
    title: "优化消息气泡与系统消息折叠渲染",
    time: "5 小时",
    initials: "LP",
  },
  {
    group: "Mobile",
    id: "clients",
    title: "客户端跨平台代码组织方式",
    time: "昨天",
    initials: "LP",
  },
  { group: "Design", id: "design", title: "侧栏布局审查", time: "昨天", initials: "DE" },
] as const;
const workingSessionId = sessions[0].id;
const groups = ["Lynxus Pro", "Mobile", "Design"];
const brandImage = {
  uri: new URL("../../../assets/dev/blueprint-ios-1024.png", import.meta.url).href,
};
const tabs = [
  { id: "threads", label: "聊天", icon: "▤" },
  { id: "pullRequests", label: "PR", icon: "⑂" },
  { id: "issues", label: "Issues", icon: "◎" },
];

function Review() {
  const [platform, setPlatform] = useState("android");
  const [dark, setDark] = useState(false);
  const [viewport, setViewport] = useState(739.2);
  const [expanded, setExpanded] = useState(true);
  const [width, setWidth] = useState(320);
  const [returnTab, setReturnTab] = useState("threads");
  const [tab, setTab] = useState("threads");
  const [selected, setSelected] = useState<(typeof sessions)[number]>(sessions[0]);
  const [notice, setNotice] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [projectKeys, setProjectKeys] = useState<ReadonlyArray<string>>([]);
  const [environment, setEnvironment] = useState("all");
  const drag = useRef<{ startX: number; startWidth: number; width: number } | null>(null);
  const colors = themeVariables[dark ? "dark" : "light"];
  const railColors = workspaceRailColors(colors);
  const sidebarDrag = useSidebarResizeMask(
    colors["--color-screen"],
    colors["--color-drawer"],
    colors["--color-primary"],
  );
  const foreground = colors["--color-drawer-foreground"];
  const muted = colors["--color-foreground-muted"];
  const icon = (value: string, color = foreground, size = 20) => (
    <Text style={{ fontSize: size, color }}>{value}</Text>
  );
  const toggle = () => {
    setExpanded((value) => !value);
    setWidth(320);
  };
  const onSelect = (id: string) => {
    setTab(id);
    if (id === "settings" || id === "usage") setReturnTab(tab);
    setNotice("");
  };
  const exclusive = tab === "usage" || tab === "settings";
  const showThread = tab === "threads" && !notice;
  const filteredSessions = sessions.filter(
    (session) =>
      (projectKeys.length === 0 || projectKeys.includes(session.group)) &&
      (environment === "all" || (session.id === "design" ? "aidev" : "nuc") === environment),
  );
  const sessionSections = [
    {
      label: "运行中",
      rows: filteredSessions.filter((session) => session.id === workingSessionId),
    },
    { label: "", rows: filteredSessions.filter((session) => session.id !== workingSessionId) },
  ].filter(({ rows }) => rows.length > 0);
  const selectedTitle =
    tab === "usage"
      ? "用量"
      : tab === "settings"
        ? "设置"
        : tab === "pullRequests"
          ? "Pull requests"
          : tab === "issues"
            ? "Issues"
            : showThread
              ? selected.title
              : "选择一个会话";
  return (
    <main>
      <div className="review-toolbar">
        <strong>移动端 UI 审查</strong>
        <label>
          平台{" "}
          <select
            aria-label="平台"
            value={platform}
            onChange={(event) => setPlatform(event.target.value)}
          >
            <option value="android">Android</option>
            <option value="ios">iOS</option>
          </select>
        </label>
        <label>
          画布{" "}
          <select
            aria-label="画布宽度"
            value={viewport}
            onChange={(event) => {
              setViewport(Number(event.target.value));
              setWidth(320);
            }}
          >
            <option value="739.2">折叠屏 · 739.2 × 800 dp</option>
            <option value="768">平板 · 768 × 800 pt</option>
            <option value="430">手机 · 430 × 800 pt</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={dark}
            onChange={(event) => setDark(event.target.checked)}
          />{" "}
          深色
        </label>
        <button onClick={toggle}>{expanded ? "收起列表" : "展开列表"}</button>
      </div>
      <p className="review-note">
        复用 apps/mobile 的 WorkspaceSidebarChrome 与分栏宽度逻辑。列表及消息为审查样例；原生 UIKit
        导航在此为 Web 适配，不能代替原生运行验收。Rail 与反向拖动柄共用移动端组件。
      </p>
      <div className="canvas-scroll">
        <div
          className="device"
          data-platform={platform}
          style={{ width: viewport, background: colors["--color-screen"] }}
        >
          <div
            className="status-bar"
            style={{ color: foreground, background: colors["--color-header"] }}
          >
            <span>14:49</span>
            <span>{platform === "ios" ? "iPadOS" : "Android"}　▰ 73%</span>
          </div>
          <View style={styles.workspace}>
            {exclusive ? null : expanded ? (
              <View style={{ width: viewport < 600 ? viewport : width, height: "100%" }}>
                <WorkspaceSidebarChrome
                  headerAction={
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="筛选会话"
                      accessibilityState={{
                        expanded: filtersOpen,
                        selected: projectKeys.length > 0 || environment !== "all",
                      }}
                      onPress={() => setFiltersOpen(!filtersOpen)}
                      style={{
                        minWidth: 44,
                        minHeight: 44,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {icon(
                        "☷",
                        projectKeys.length || environment !== "all"
                          ? colors["--color-primary"]
                          : foreground,
                        24,
                      )}
                    </Pressable>
                  }
                  brandImage={brandImage}
                  newThreadLabel="新建会话"
                  newThreadIcon={icon("＋", colors["--color-primary-foreground"], 30)}
                  tabs={tabs.map((item) => ({ ...item, icon: icon(item.icon) }))}
                  footer={[
                    { id: "usage", label: "用量", icon: icon("▥") },
                    { id: "settings", label: "设置", icon: icon("⚙") },
                  ]}
                  selectedTab={tab}
                  palette={{
                    background: colors["--color-drawer"],
                    foreground,
                    border: colors["--color-border"],
                    accent: colors["--color-primary"],
                    accentForeground: colors["--color-primary-foreground"],
                  }}
                  bottomInset={platform === "ios" ? 24 : 12}
                  onNewThread={() => {
                    setNotice("新会话草稿");
                    setExpanded(false);
                  }}
                  onSelect={onSelect}
                >
                  {filtersOpen ? (
                    <View
                      style={{ padding: 16, gap: 12, backgroundColor: colors["--color-drawer"] }}
                    >
                      <label style={{ color: foreground }}>
                        环境{" "}
                        <select
                          aria-label="环境"
                          value={environment}
                          onChange={(event) => setEnvironment(event.target.value)}
                        >
                          <option value="all">全部环境</option>
                          <option value="nuc">nuc</option>
                          <option value="aidev">aidev</option>
                        </select>
                      </label>
                      <Text style={{ color: foreground }}>项目（可多选）</Text>
                      {groups.map((group) => (
                        <label key={group} style={{ color: foreground }}>
                          <input
                            type="checkbox"
                            checked={projectKeys.includes(group)}
                            onChange={() =>
                              setProjectKeys((keys) =>
                                keys.includes(group)
                                  ? keys.filter((key) => key !== group)
                                  : [...keys, group],
                              )
                            }
                          />
                          {group}
                        </label>
                      ))}
                      <button
                        onClick={() => {
                          setProjectKeys([]);
                          setEnvironment("all");
                        }}
                      >
                        清除筛选
                      </button>
                    </View>
                  ) : null}
                  <ScrollView style={{ flex: 1 }}>
                    {tab === "threads" ? (
                      sessionSections.map(({ label, rows }) => (
                        <View key={label}>
                          {label ? (
                            <Text style={[styles.group, { color: muted }]}>{label}</Text>
                          ) : null}
                          {rows.map((session) => (
                            <Pressable
                              key={session.id}
                              accessibilityRole="button"
                              accessibilityLabel={session.title}
                              onPress={() => {
                                setSelected(session);
                                setNotice("");
                                if (viewport < 600) setExpanded(false);
                              }}
                              style={[
                                styles.session,
                                {
                                  backgroundColor:
                                    session.id === selected.id
                                      ? colors["--color-thread-selected"]
                                      : "transparent",
                                  borderBottomColor: colors["--color-border"],
                                },
                              ]}
                            >
                              <View
                                style={[
                                  styles.avatar,
                                  { backgroundColor: colors["--color-secondary"] },
                                ]}
                              >
                                <Text style={{ color: foreground, fontSize: 11 }}>
                                  {session.initials}
                                </Text>
                              </View>
                              <View style={{ flex: 1, gap: 6 }}>
                                <Text
                                  style={[SIDEBAR_SESSION_TITLE_STYLE, { color: foreground }]}
                                  numberOfLines={2}
                                >
                                  {session.title}
                                </Text>
                                <Text style={{ color: muted, fontSize: 12 }}>
                                  ▱　nuc　·　{session.time}
                                </Text>
                              </View>
                            </Pressable>
                          ))}
                        </View>
                      ))
                    ) : (
                      <Text style={[styles.group, { color: muted }]}>
                        {selectedTitle} 审查入口已选中
                      </Text>
                    )}
                  </ScrollView>
                </WorkspaceSidebarChrome>
              </View>
            ) : viewport >= 600 ? (
              <WorkspaceContextRail
                colors={railColors}
                dark={dark}
                items={sessions.map((session) => ({
                  id: session.id,
                  label: session.title,
                  kind: "session" as const,
                  initials: session.initials,
                  tone: session.id === "design" ? "violet" : "blue",
                  status: session.id === workingSessionId ? "working" : "idle",
                  statusLabel: session.id === workingSessionId ? "运行中" : undefined,
                }))}
                selectedId={selected.id}
                expandLabel="展开 Session 列表"
                dismissPreviewLabel="关闭会话标题"
                viewportWidth={viewport}
                onRequestOlder={undefined}
                retryOlder={undefined}
                retryOlderLabel="重试加载早期会话"
                bottomInset={platform === "ios" ? 24 : 12}
                footer={[
                  {
                    id: "usage",
                    label: "用量",
                    icon: icon("▥", railColors.unselectedColor),
                    onPress: () => onSelect("usage"),
                  },
                  {
                    id: "create",
                    label: "新建会话",
                    icon: icon("＋", railColors.selectedColor, 30),
                    onPress: () => setNotice("新会话草稿"),
                  },
                  {
                    id: "settings",
                    label: "设置",
                    icon: icon("⚙", railColors.unselectedColor),
                    onPress: () => onSelect("settings"),
                  },
                ]}
                onPullOpen={(translation) => {
                  setWidth(
                    resizedSidebarWidth(
                      SIDEBAR_RAIL_WIDTH,
                      Math.max(SIDEBAR_SNAP_WIDTH - SIDEBAR_RAIL_WIDTH, translation),
                      viewport,
                    ),
                  );
                  setExpanded(true);
                }}
                onDragStart={() => sidebarDrag.controller.begin(SIDEBAR_RAIL_WIDTH)}
                onDragMove={(translation) =>
                  sidebarDrag.controller.move(
                    Math.min(viewport - 320, SIDEBAR_RAIL_WIDTH + translation),
                  )
                }
                onDragEnd={sidebarDrag.controller.end}
                onExpand={() => {
                  if (tab === "usage" || tab === "settings") onSelect("threads");
                  setExpanded(true);
                }}
                onSelect={({ id }) => {
                  const session = sessions.find((candidate) => candidate.id === id);
                  if (session) {
                    setSelected(session);
                    setTab("threads");
                    setNotice("");
                  }
                }}
              />
            ) : null}
            {!exclusive && expanded && viewport >= 600 ? (
              <div
                className="pane-grip"
                role="separator"
                aria-label="调整 Session 列表宽度"
                aria-orientation="vertical"
                aria-valuenow={width}
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    const next = resizedSidebarWidth(
                      width,
                      event.key === "ArrowLeft" ? -24 : 24,
                      viewport,
                    );
                    setWidth(next);
                    event.preventDefault();
                  }
                }}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  drag.current = { startX: event.clientX, startWidth: width, width };
                  sidebarDrag.controller.begin(width);
                }}
                onPointerMove={(event) => {
                  const current = drag.current;
                  if (current) {
                    current.width = resizedSidebarWidth(
                      current.startWidth,
                      event.clientX - current.startX,
                      viewport,
                    );
                    sidebarDrag.controller.move(current.width);
                  }
                }}
                onPointerUp={(event) => {
                  const current = drag.current;
                  if (current) {
                    const translation = event.clientX - current.startX;
                    if (shouldSnapSidebar(current.startWidth, translation)) setExpanded(false);
                    else setWidth(resizedSidebarWidth(current.startWidth, translation, viewport));
                  }
                  drag.current = null;
                  sidebarDrag.controller.end();
                }}
                onPointerCancel={() => {
                  drag.current = null;
                  sidebarDrag.controller.end();
                }}
              >
                <span />
              </div>
            ) : null}
            {exclusive || !(expanded && viewport < 600) ? (
              <View style={[styles.detail, { backgroundColor: colors["--color-screen"] }]}>
                <View
                  style={[styles.detailHeader, { borderBottomColor: colors["--color-border"] }]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      exclusive || viewport < 600
                        ? "返回"
                        : expanded
                          ? "收起 Session 列表"
                          : "展开 Session 列表"
                    }
                    onPress={exclusive ? () => setTab(returnTab) : toggle}
                    style={styles.toggle}
                  >
                    {icon(exclusive || viewport < 600 ? "‹" : "☷")}
                  </Pressable>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{ color: foreground, fontSize: 16, fontWeight: "600" }}
                      numberOfLines={1}
                    >
                      {notice || selectedTitle}
                    </Text>
                    <Text style={{ color: muted, fontSize: 12, marginTop: 4 }}>
                      {exclusive ? null : `${selected.group} · nuc`}
                    </Text>
                  </View>
                </View>
                {showThread ? (
                  <>
                    <ScrollView contentContainerStyle={styles.messages}>
                      <Text style={{ color: muted, fontSize: 12 }}>
                        所属项目 / {selected.group}
                      </Text>
                      <View
                        style={[
                          styles.userMessage,
                          { backgroundColor: colors["--color-thread-selected"] },
                        ]}
                      >
                        <Text style={{ color: foreground, fontSize: 15, lineHeight: 24 }}>
                          展开列表时只保留顶部的聊天、PR、Issues；收起后仅显示最近 Session
                          的项目缩写图标。
                        </Text>
                      </View>
                      <Text style={{ color: foreground, fontSize: 15, lineHeight: 27 }}>
                        拖动列表与详情之间的分隔柄可以调整宽度。向左收窄并松手后，列表吸附收起为
                        Rail。点击左上角即可重新展开。
                      </Text>
                      <Text style={{ color: muted, fontSize: 12 }}>
                        审查样例内容 · 不连接生产会话
                      </Text>
                    </ScrollView>
                    <View style={[styles.composer, { borderColor: colors["--color-border"] }]}>
                      <Text style={{ color: muted }}>＋　问点什么</Text>
                      <Text style={{ color: muted }}>↑</Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.emptyDetail}>
                    <Text style={{ color: muted }}>{notice || selectedTitle}</Text>
                  </View>
                )}
              </View>
            ) : null}
            {sidebarDrag.mask}
          </View>
          <div className="home-indicator">
            <span />
          </div>
        </div>
      </div>
      <p className="review-note" aria-live="polite">
        {platform === "ios" ? "iOS" : "Android"} 预览 ·{" "}
        {exclusive
          ? "全屏页面；列表和 Rail 隐藏"
          : expanded
            ? `列表展开 ${viewport < 600 ? viewport : width} pt；Rail 隐藏`
            : viewport >= 600
              ? "列表收起；仅显示 72 pt Rail"
              : "会话详情；返回一次显示列表"}
      </p>
    </main>
  );
}

const styles = StyleSheet.create({
  workspace: { flex: 1, flexDirection: "row", minHeight: 0 },
  group: { fontSize: 12, paddingHorizontal: 20, paddingVertical: 16 },
  session: {
    ...SIDEBAR_SESSION_ROW_STYLE,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
  },
  detail: { flex: 1, minWidth: 0 },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 16,
    paddingRight: 20,
    minHeight: 80,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  emptyDetail: { flex: 1, alignItems: "center", justifyContent: "center" },
  toggle: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  messages: { padding: 28, gap: 28 },
  userMessage: { alignSelf: "flex-end", maxWidth: "90%", padding: 16, borderRadius: 18 },
  composer: {
    margin: 20,
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 26,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
  },
});

createRoot(document.getElementById("root")!).render(<Review />);
