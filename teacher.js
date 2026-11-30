(() => {
    const get = id => document.getElementById(id);
    const client = window.lessonClient;
    const login = get('login');
    const status = get('status');
    const dashboard = get('dashboard');
    const timestamp = value => value ? new Date(value).toLocaleString('zh-TW') : '—';
    const categories = { body: '身體感受', action: '關愛行動', participate: '一起參與', heart: '心裡感受', distractor: '其他句子' };
    let activeSeat = null;
    let detailOffset = 0;
    let detailRequest = 0;
    let authorized = false;
    let refreshing = false;
    let deleting = false;
    let drawTimer;
    let overlayTimer;
    let audio;
    const drawButton = get('draw');
    const drawResult = get('draw-result');
    const drawMode = get('draw-mode');
    const resetDraw = get('reset-draw');
    const drawnSeats = new Set();
    const studentRows = new Map();
    const seatButtons = new Map();
    const detailRow = get('detail-template').content.firstElementChild.cloneNode(true);

    if (!client) {
        status.textContent = '教師後台尚未設定 Supabase。';
        login.querySelector('button').disabled = true;
        get('passkey-login').disabled = true;
        return;
    }

    function append(parent, tag, value) {
        const el = document.createElement(tag);
        el.textContent = value;
        parent.append(el);
        return el;
    }

    const statistics = createLessonStatistics(get, append);
    for (const seat of lessonSeats) {
        const button = append(get('seat-buttons'), 'button', seat);
        button.type = 'button';
        button.setAttribute('aria-label', `查看 ${seat} 號作答`);
        button.addEventListener('click', () => {
            void details(seat);
            studentRows.get(seat)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        });
        seatButtons.set(seat, button);
    }

    function closeDetails() {
        studentRows.get(activeSeat)?.querySelector('button').setAttribute('aria-expanded', 'false');
        activeSeat = null;
        detailRequest++;
        detailRow.remove();
    }

    async function details(seat, more = false, notice = '') {
        const row = studentRows.get(seat);
        if (!row || deleting) return;
        if (activeSeat !== seat) {
            closeDetails();
            row.after(detailRow);
            row.querySelector('button').setAttribute('aria-expanded', 'true');
        }
        activeSeat = seat;
        const request = ++detailRequest;
        const offset = more ? detailOffset : 0;
        const list = get('details');
        const moreButton = get('more');
        const clearButton = get('clear');
        get('detail-title').textContent = `座號 ${seat} 的作答明細`;
        get('detail-status').textContent = '讀取中…';
        moreButton.disabled = true;
        clearButton.disabled = true;
        if (!more) {
            list.replaceChildren();
            moreButton.hidden = true;
        }
        const { data, error } = await client.from('lesson11_events').select('*')
            .eq('seat', seat).order('received_at', { ascending: false })
            .order('id', { ascending: false }).range(offset, offset + 39);
        if (!authorized || request !== detailRequest) return;
        moreButton.disabled = false;
        if (error) {
            get('detail-status').textContent = '明細讀取失敗，請按「更新」再試一次。';
            clearButton.disabled = !list.children.length;
            return;
        }
        get('detail-status').textContent = notice;
        if (!data.length && !more) append(list, 'li', '尚無作答');
        for (const row of data) {
            const p = row.payload;
            const prefix = `${timestamp(row.received_at)}｜任務 ${row.task}`;
            let answer = '';
            if (row.kind === 'choice') {
                answer = `第 ${row.item} 題｜${p.correct ? '答對' : '答錯'}\n${p.question}\n作答：${p.answer}`;
            } else if (row.kind === 'classification') {
                const placements = Array.isArray(p.placements) ? p.placements : [];
                const lines = placements.filter(card => card && typeof card === 'object').map(card =>
                    `${card.text} → ${categories[card.category] || card.category}${card.category === card.expected ? ' ✓' : ' ✗'}`);
                answer = [`分類第 ${p.attempt} 次｜已答對 ${p.correct}/10 張｜本次錯 ${p.incorrect} 張`, ...lines].join('\n');
            } else {
                answer = `心得｜${p.answer}`;
            }
            append(list, 'li', `${prefix}｜${answer}`);
        }
        detailOffset = offset + data.length;
        moreButton.hidden = data.length < 40;
        clearButton.disabled = detailOffset === 0;
    }

    async function refresh() {
        if (!authorized || refreshing) return;
        refreshing = true;
        try {
            const [overview, latest] = await Promise.all([
                client.rpc('lesson11_overview'), client.rpc('lesson11_latest_answers')
            ]);
            if (!authorized) return;
            if (overview.error || latest.error) throw overview.error || latest.error;
            const data = overview.data.filter(student => lessonSeats.includes(student.seat));
            statistics.update(latest.data);
            const rows = get('rows');
            const seats = new Set(data.map(student => student.seat));
            for (const [seat, row] of studentRows) {
                if (seats.has(seat)) continue;
                if (activeSeat === seat) closeDetails();
                row.remove();
                studentRows.delete(seat);
            }
            for (const student of data) {
                let tr = studentRows.get(student.seat);
                if (!tr) {
                    tr = document.createElement('tr');
                    const heading = append(tr, 'th', '');
                    heading.scope = 'row';
                    const seat = append(heading, 'button', student.seat);
                    seat.type = 'button';
                    seat.setAttribute('aria-expanded', 'false');
                    seat.addEventListener('click', () => {
                        if (deleting) return;
                        if (activeSeat === student.seat) closeDetails();
                        else void details(student.seat);
                    });
                    for (let i = 0; i < 4; i++) append(tr, 'td', '');
                    const next = [...studentRows.keys()].sort((a, b) => a - b).find(seat => seat > student.seat);
                    rows.insertBefore(tr, studentRows.get(next) ?? null);
                    studentRows.set(student.seat, tr);
                }
                for (const task of [1, 2, 3]) {
                    const progress = student.tasks[String(task)];
                    let label = '未作答';
                    if (progress) {
                        const sections = [];
                        if (progress.total) sections.push(`選擇 ${progress.answered}/${progress.total}（對 ${progress.correct}）`);
                        if (progress.classified !== null) sections.push(`分類 ${progress.classified}/10`);
                        if (progress.reflection) sections.push('已寫心得');
                        label = sections.join(' · ');
                    }
                    tr.cells[task].textContent = label;
                }
                tr.cells[4].textContent = timestamp(student.last_answer);
            }
            updateDrawControls();
            const started = data.filter(row => row.last_answer).length;
            get('summary').textContent = `${started} / ${data.length} 人已作答`;
            status.textContent = `最後更新 ${timestamp(new Date())}（每 5 秒自動更新全班進度）`;
        } catch {
            status.textContent = '全班進度更新失敗，請檢查連線。';
        } finally {
            refreshing = false;
        }
    }

    function playNotes(notes) {
        if (!audio || audio.state !== 'running') return;
        const start = audio.currentTime;
        for (const [frequency, delay, duration] of notes) {
            const tone = audio.createOscillator();
            const volume = audio.createGain();
            tone.frequency.value = frequency;
            volume.gain.setValueAtTime(.001, start + delay);
            volume.gain.exponentialRampToValueAtTime(.16, start + delay + .012);
            volume.gain.exponentialRampToValueAtTime(.001, start + delay + duration);
            tone.connect(volume).connect(audio.destination);
            tone.start(start + delay);
            tone.stop(start + delay + duration);
        }
    }

    function eligibleSeats() {
        return [...studentRows.keys()].filter(seat => drawMode.value === 'repeat' || !drawnSeats.has(seat));
    }

    function updateDrawControls() {
        const exhausted = drawMode.value === 'unique' && studentRows.size > 0 && !eligibleSeats().length;
        const busy = Boolean(drawTimer || overlayTimer);
        drawButton.disabled = busy || !eligibleSeats().length;
        drawMode.disabled = busy;
        resetDraw.hidden = drawMode.value !== 'unique';
        resetDraw.disabled = busy || !drawnSeats.size;
        drawButton.textContent = exhausted ? '本輪已抽完' : '抽座號';
    }

    drawMode.addEventListener('change', updateDrawControls);
    resetDraw.addEventListener('click', () => {
        drawnSeats.clear();
        for (const button of seatButtons.values()) button.classList.remove('drawn-seat');
        drawResult.hidden = true;
        updateDrawControls();
    });

    drawButton.addEventListener('click', () => {
        const seats = eligibleSeats();
        if (!authorized || drawTimer || overlayTimer || !seats.length) return;
        const sample = () => seats[Math.floor(Math.random() * seats.length)];
        const winner = sample();
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (AudioContext) {
                audio ??= new AudioContext();
                void audio.resume().catch(() => {});
            }
        } catch {
            audio = null;
        }
        drawButton.disabled = true;
        drawMode.disabled = true;
        resetDraw.disabled = true;
        drawResult.hidden = false;
        for (const button of seatButtons.values()) button.classList.remove('drawn-seat');
        drawResult.className = 'rolling';
        drawResult.setAttribute('aria-busy', 'true');
        const animate = () => { drawResult.textContent = `抽籤中… ${sample()} 號`; };
        animate();
        let tick = 0;
        drawTimer = setInterval(() => {
            if (++tick < 12) {
                animate();
                playNotes([[300 + tick * 28, 0, .085]]);
                return;
            }
            clearInterval(drawTimer);
            drawTimer = undefined;
            drawnSeats.add(winner);
            drawResult.className = 'winner';
            drawResult.textContent = `抽中 ${winner} 號！`;
            seatButtons.get(winner)?.classList.add('drawn-seat');
            drawResult.setAttribute('aria-busy', 'false');
            clearTimeout(overlayTimer);
            get('draw-number').textContent = `${winner} 號`;
            get('draw-overlay').hidden = false;
            overlayTimer = setTimeout(() => {
                overlayTimer = undefined;
                get('draw-overlay').hidden = true;
                updateDrawControls();
            }, 2000);
            updateDrawControls();
            playNotes([[523, 0, .18], [659, .10, .18], [784, .20, .18], [1047, .31, .36]]);
        }, 110);
    });

    detailRow.querySelector('#more').addEventListener('click', () => void details(activeSeat, true));
    detailRow.querySelector('#clear').addEventListener('click', async () => {
        const seat = activeSeat;
        if (!authorized || deleting || seat === null) return;
        if (!window.confirm(`確定刪除 ${seat} 號的全部作答、訂正與心得？刪除後無法復原。`)) return;
        const button = get('clear');
        const more = get('more');
        const message = get('detail-status');
        deleting = true;
        button.disabled = true;
        more.disabled = true;
        message.textContent = '刪除中…';
        let deleted = false;
        try {
            const { error } = await client.from('lesson11_events').delete().eq('seat', seat);
            if (error) throw error;
            deleted = true;
        } catch {
            message.textContent = '刪除失敗，請確認後端已啟用教師刪除權限及網路連線。';
            button.disabled = false;
            more.disabled = false;
        } finally {
            deleting = false;
        }
        if (deleted && authorized && activeSeat === seat) {
            void details(seat, false, '作答資料已刪除。');
            void refresh();
        }
    });

    async function authorize(user) {
        const { data, error } = await client.from('lesson11_teachers')
            .select('user_id').eq('user_id', user.id).maybeSingle();
        if (error) { status.textContent = '無法驗證教師權限，請確認後端設定。'; return; }
        if (!data) {
            await client.auth.signOut();
            status.textContent = '這個帳號沒有教師權限。';
            return;
        }
        authorized = true;
        get('login-panel').hidden = true;
        dashboard.hidden = false;
        await refresh();
    }

    login.addEventListener('submit', async event => {
        event.preventDefault();
        const submit = login.querySelector('button');
        submit.disabled = true;
        try {
            const { data, error } = await client.auth.signInWithPassword({
                email: get('email').value.trim(), password: get('password').value
            });
            get('password').value = '';
            if (error) {
                status.textContent = '登入失敗，請確認帳號、密碼與網路連線。';
                return;
            }
            await authorize(data.user);
        } catch {
            status.textContent = '目前無法連線，請稍後再試。';
        } finally { submit.disabled = false; }
    });
    get('passkey-login').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
            const { data, error } = await client.auth.signInWithPasskey();
            if (error || !data?.user) {
                status.textContent = '通行金鑰登入未完成。可重試，或先用原有密碼登入並設定。';
                return;
            }
            await authorize(data.user);
        } catch {
            status.textContent = '這個瀏覽器目前無法使用通行金鑰，請用原有密碼登入。';
        } finally { button.disabled = false; }
    });
    get('passkey-register').addEventListener('click', async event => {
        if (!authorized) return;
        const button = event.currentTarget;
        const message = get('passkey-status');
        button.disabled = true;
        try {
            const { error } = await client.auth.registerPasskey();
            message.textContent = error
                ? '未完成設定。請確認裝置支援通行金鑰，再試一次。'
                : '通行金鑰已設定。下次可選「使用通行金鑰登入」。';
        } catch {
            message.textContent = '這個瀏覽器目前無法設定通行金鑰。';
        } finally { button.disabled = false; }
    });
    get('logout').addEventListener('click', async () => {
        authorized = false;
        closeDetails();
        get('rows').replaceChildren();
        studentRows.clear();
        clearInterval(drawTimer);
        drawTimer = undefined;
        clearTimeout(overlayTimer);
        overlayTimer = undefined;
        get('draw-overlay').hidden = true;
        drawnSeats.clear();
        for (const button of seatButtons.values()) button.classList.remove('drawn-seat');
        updateDrawControls();
        drawResult.hidden = true;
        statistics.update([]);
        get('passkey-status').textContent = '';
        dashboard.hidden = true;
        get('login-panel').hidden = false;
        const { error } = await client.auth.signOut();
        status.textContent = error ? '登出失敗，請重新登入後再試。' : '已登出';
    });
    get('refresh').addEventListener('click', () => {
        void refresh();
        if (activeSeat !== null) void details(activeSeat);
    });
    setInterval(refresh, 5000);
    client.auth.getSession().then(({ data }) => {
        if (data.session) void authorize(data.session.user);
    });
})();
