import { ImageResponse } from "next/og";
export const size={width:64,height:64};export const contentType="image/png";
export default function Icon(){return new ImageResponse(<div style={{width:"100%",height:"100%",display:"flex"}}><svg width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#9A0000" /><path d="M16 18H48M25 29H44L40 47C39.5 49 37 50 33 48M32 19C31 34 25 44 17 49" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" /></svg></div>,size);}
