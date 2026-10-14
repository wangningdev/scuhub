const sections = ["教务学习", "奖助办事", "科研竞赛", "校园生活", "就业发展"];

export default function SectionsLoading() {
  return <main className="workspace-main" aria-busy="true">
    <div className="view-heading">
      <div>
        <span className="heading-kicker">万事屋 · 个人信息小站</span>
        <h1>分板块浏览</h1>
        <p role="status">正在加载分板块信息…</p>
      </div>
    </div>
    <div className="section-board" aria-hidden="true">
      {sections.map((section) => <section className="section-column" key={section}>
        <header><div><span>{section}</span></div></header>
        <p className="section-empty">正在整理通知…</p>
      </section>)}
    </div>
  </main>;
}
