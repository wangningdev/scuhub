const worker = {
  fetch() { return new Response(null, { status: 404 }); },
  scheduled(event: { cron: string }) {
    console.log(JSON.stringify({ status: "paused", reason: "official_sources_reject_cloud_egress", cron: event.cron, checkedAt: new Date().toISOString() }));
  },
};
export default worker;
