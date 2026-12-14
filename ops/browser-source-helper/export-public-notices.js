// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Invoked by the generated browser bookmark.
async function exportPublicNotices() {
  try {
    const config = {
      "https://gs.scu.edu.cn/": { id: "gs", selector: ".notlic.fr" },
      "https://tuanwei.scu.edu.cn/index/gg.htm": { id: "tuanwei", selector: "main.innerbox" },
    }[location.href];
    if (!config) throw new Error("请在研究生院首页通知公告或校团委公开公告列表页面使用此书签。");
    const root = document.querySelector(config.selector);
    if (!root) throw new Error("当前页面没有识别到正常通知列表；请先在浏览器中正常打开官网。");
    const rows = root.querySelectorAll(config.id === "gs" ? ":scope > .hd > ul:first-child > li" : ":scope > ul > li.hvr-underline-from-left");
    const urls = [...new Set(Array.from(rows).flatMap((row) => {
      const anchor = row.querySelector("a[href]");
      if (!anchor) return [];
      const url = new URL(anchor.getAttribute("href"), location.href);
      return url.origin === location.origin && !url.search && !url.hash && !url.username && !url.password && /^\/info\/\d+\/\d+\.htm$/.test(url.pathname) ? [url.href] : [];
    }))].slice(0, 10);
    if (!urls.length) throw new Error("当前页面没有可导出的同源公开通知。");
    function publicClone(element) {
      const clone = element.cloneNode(true);
      clone.querySelectorAll("script,style,noscript,form,input,textarea,iframe").forEach((item) => item.remove());
      return clone.outerHTML;
    }
    const capturedAt = new Date().toISOString();
    const listHtml = `<html><body>${publicClone(root)}</body></html>`;
    const details = [];
    for (const url of urls) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      try {
        const response = await fetch(url, { credentials: "same-origin", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000) });
        if (!response.ok || response.url !== url || !(response.headers.get("content-type") || "").includes("text/html")) continue;
        const html = await response.text();
        if (html.length > 1500000) continue;
        const doc = new DOMParser().parseFromString(html, "text/html");
        const originalMeta = Array.from(doc.querySelectorAll("meta[name]")).find((item) => item.getAttribute("name").toLowerCase() === "pubdate");
        const content = doc.querySelector("#vsb_content,[id^='vsb_content_'],#mycontent,.v_news_content,.detail-content,.detail-text,.article-content,article,.TRS_Editor");
        if (!originalMeta || !content || content.textContent.trim().length < 25) continue;
        const meta = doc.createElement("meta");
        meta.name = "PubDate";
        meta.content = originalMeta.getAttribute("content") || "";
        details.push({ url, html: `<html><head>${meta.outerHTML}</head><body>${publicClone(content)}</body></html>` });
      } catch { /* A failed request supplies no publishable detail. */ }
    }
    if (!details.length) throw new Error("没有取得带官方发布日期的正文，因此没有导出文件。请在普通浏览器中手动确认详情页是否可以正常阅读。");
    const snapshot = { capturedAt, sources: [{ id: config.id, listUrl: location.href, listHtml, details }] };
    const downloadUrl = URL.createObjectURL(new Blob([JSON.stringify(snapshot)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `scu24h-public-${config.id}-${Date.now()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 60000);
    alert(`已导出 ${details.length} 篇公开通知正文。请在30分钟内导入，避免快照过期。`);
  } catch (error) { alert(error.message); }
}
