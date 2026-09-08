import { ImageResponse } from "next/og";
export const alt = "校园信息小站｜川大24H 非官方校园信息入口";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "#f5f6f8",
        padding: 56,
        color: "#25272b",
        fontFamily: "sans-serif",
        gap: 28,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          fontSize: 36,
          fontWeight: 700,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 60,
            height: 60,
            borderRadius: 14,
            background: "#981f37",
            color: "white",
          }}
        >
          川
        </div>
        校园信息小站 · 川大24H
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          background: "white",
          border: "1px solid #e9ebef",
          borderRadius: 16,
          padding: 40,
          gap: 24,
        }}
      >
        <div style={{ fontSize: 46, fontWeight: 700 }}>你的校园信息入口</div>
        <div style={{ fontSize: 24, color: "#757b84" }}>
          搜索校园系统、通知或关键词
        </div>
        <div style={{ display: "flex", gap: 20, marginTop: 18 }}>
          {["常用入口", "校园通知", "近期截止"].map((label) => (
            <div
              key={label}
              style={{
                display: "flex",
                padding: "20px 36px",
                borderRadius: 12,
                background: "#fbf0f2",
                color: "#981f37",
                fontSize: 25,
              }}
            >
              {label}
            </div>
          ))}
        </div>
      </div>
      <div style={{ fontSize: 20, color: "#757b84" }}>
        非官方校园信息入口 · 办理事项以官方原文为准
      </div>
    </div>,
    size,
  );
}
