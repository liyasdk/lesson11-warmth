(() => {
    const client = window.lessonClient;
    const form = document.getElementById('join-class');
    const input = document.getElementById('class-code');
    const submit = form.querySelector('button');
    const key = 'lesson11-seat-session-v2';
    const params = new URLSearchParams(location.search);
    const test = params.get('test') === '100';
    window.lessonTest = test;
    let session = {};
    if (!test) {
        try { session = JSON.parse(sessionStorage.getItem(key) || '{}'); } catch {}
    }
    let seat = test ? 100 : session.seat;
    const queue = session.queue || [];
    const answers = new Map(session.answers || []);
    let syncing = false;

    for (const number of lessonSeats) input.add(new Option(number, number));
    input.add(new Option('100 號（測試）', '100'));
    input.value = test ? '' : seat || '';
    if (test) {
        form.style.display = 'none';
        document.getElementById('finish-test').hidden = false;
        document.getElementById('finish-test').onclick = () => location.replace(
            params.get('from') === 'student' ? './' : 'teacher.html'
        );
        addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
    }

    function show(message) {
        document.getElementById('class-status').textContent = message;
        document.getElementById('student-sync').textContent = message;
    }

    function persist() {
        if (test) return;
        try {
            sessionStorage.setItem(key, JSON.stringify({ seat, queue, answers: [...answers] }));
        } catch {}
    }

    async function sync() {
        if (!client || !seat || test || syncing || !queue.length) return;
        syncing = true;
        submit.disabled = true;
        try {
            while (queue.length) {
                const { error } = await client.rpc('lesson11_submit_seat', {
                    p_seat: seat, p_event: queue[0]
                });
                if (error) throw error;
                queue.shift();
                persist();
            }
            show('座號 ' + seat + '｜作答已同步');
        } catch {
            show('座號 ' + seat + '｜' + queue.length + ' 筆待同步，請保持此分頁開啟');
        } finally {
            syncing = false;
            submit.disabled = false;
        }
    }

    form.addEventListener('submit', event => {
        event.preventDefault();
        if (test || syncing || queue.length) return;
        const next = Number(input.value);
        if (next === 100) {
            location.assign('./?test=100&from=student');
            return;
        }
        if (!lessonSeats.includes(next)) return;
        const changed = seat !== next;
        seat = next;
        if (changed) answers.clear();
        persist();
        if (changed) location.reload();
    });

    window.requireLessonSeat = () => {
        if (seat) return true;
        switchGameView('hub');
        input.focus();
        show('請先選擇座號並加入課堂。');
        return false;
    };
    window.lessonAnswers = answers;
    window.recordAnswer = (kind, task, item, payload) => {
        if (!seat) return;
        const event = { id: crypto.randomUUID(), kind, task, item, payload };
        answers.set([kind, task, item].join(':'), event);
        if (client && !test) queue.push(event);
        persist();
        void sync();
    };

    show(test ? '100 號｜教師測試，離開即自動清除' : seat
        ? '座號 ' + seat + (client ? '｜已加入課堂' : '｜本機練習，作答未上傳')
        : '請先選擇座號並加入課堂。');
    addEventListener('online', sync);
    setInterval(sync, 5000);
    void sync();
})();
