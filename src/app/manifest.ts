import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "万事屋｜个人信息小站",
    short_name: "万事屋",
    description: "面向四川大学学生的个人信息小站",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f5f7",
    theme_color: "#9a0000",
    lang: "zh-CN",
    icons: [{ src: "/wanshiwu-mark.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
