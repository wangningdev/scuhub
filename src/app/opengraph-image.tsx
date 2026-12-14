import { ImageResponse } from "next/og";
import { ogTextPaths } from "@/lib/og-text-paths";
export const alt = "万事屋｜个人信息小站";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

function OutlinedText({ name, color = "#25272b" }: { name: keyof typeof ogTextPaths; color?: string }) {
  const text = ogTextPaths[name];
  return <svg width={text.width} height={text.height} viewBox={`0 0 ${text.width} ${text.height}`} role="img" aria-label={text.text}><path d={text.path} fill={color} /></svg>;
}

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
            background: "#9a0000",
            color: "white",
          }}
        >
          <svg width="60" height="60" viewBox="0 0 64 64"><path d="M16 18H48M25 29H44L40 47C39.5 49 37 50 33 48M32 19C31 34 25 44 17 49" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
        <OutlinedText name="brand" />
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
        <div style={{ display: "flex", fontSize: 46, fontWeight: 700 }}><OutlinedText name="headline" /></div>
        <div style={{ display: "flex", fontSize: 24, color: "#757b84" }}>
          <OutlinedText name="search" color="#757b84" />
        </div>
        <div style={{ display: "flex", gap: 20, marginTop: 18 }}>
          {(["sites", "notices", "deadlines"] as const).map((name) => (
            <div
              key={name}
              style={{
                display: "flex",
                padding: "20px 36px",
                borderRadius: 12,
                background: "#f7ebeb",
                color: "#9a0000",
                fontSize: 25,
              }}
            >
              <OutlinedText name={name} color="#9a0000" />
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 20, color: "#757b84" }}>
        <OutlinedText name="footer" color="#757b84" />
      </div>
    </div>,
    size,
  );
}
