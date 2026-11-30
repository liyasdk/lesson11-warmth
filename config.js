window.lessonConfig = {
    url: "https://gomakaqzkifrpuijreku.supabase.co",
    publishableKey: "sb_publishable_QXmMBEmOmDNxCIA56ekxwQ_V6twUgoA"
};
window.lessonClient = window.supabase && !lessonConfig.url.includes("YOUR_PROJECT_REF")
    ? supabase.createClient(lessonConfig.url, lessonConfig.publishableKey, {
        auth: { experimental: { passkey: true } }
    })
    : null;
