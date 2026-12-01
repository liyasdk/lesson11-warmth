
function createLessonStatistics(get, append, playCoinReveal) {
    const picker = get('stats-question');
    const panel = get('stats-panel');
    const colors = ['#246a62', '#9f512e', '#445dab', '#774784', '#94630e'];
    let submissions = new Map();
    let currentRanking;
    let currentRoster;
    const coinResults = get('coin-results');
    const coinToggle = get('show-coin-results');
    const celebration = get('coin-celebration');
    let celebrationTimer;
    const rosterSeats = [...lessonSeats].sort((a, b) => a - b);
    let task = 1;
    let kind = 'choice';
    let selectedSeat;
    let questions = [];
    const percent = (count, total) => total ? Math.round(count / total * 100) + '%' : '—';
    const seatList = seats => seats.length ? seats.join('、') + ' 號' : '無';
    const taskButtons = Array.from(get('stats-tasks').querySelectorAll('button'));
    const kindButtons = Array.from(get('stats-kinds').querySelectorAll('button'));
    const previous = get('stats-previous');
    const next = get('stats-next');

    function selectQuestions() {
        const canClassify = lessonQuestions.some(question => question.task === task && question.kind === 'classification');
        get('stats-classification').hidden = !canClassify;
        if (!canClassify) kind = 'choice';
        for (const button of taskButtons) button.setAttribute('aria-pressed', String(Number(button.dataset.task) === task));
        for (const button of kindButtons) button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
        questions = lessonQuestions.filter(question => question.task === task && question.kind === kind);
        picker.replaceChildren(...questions.map((question, index) => new Option(
            (kind === 'choice' ? '第 ' + lessonChoiceNumber(question.item) + ' 題｜' : '句卡 ' + (index + 1) + '｜') + question.title,
            index
        )));
        renderChart();
    }

    function renderChart() {
        if (panel.hidden) return;
        const index = Number(picker.value);
        previous.disabled = index === 0;
        next.disabled = index >= questions.length - 1;
        const question = questions[index];
        const list = get('stats-options');
        const groups = new Map(question.options.map(option => [option, []]));
        const isChoice = question.kind === 'choice';
        get('stats-title').textContent = question.title;
        let selectedAnswer;
        for (const [seat, answers] of submissions) {
            const { task, kind, item } = question;
            const response = answers.get([kind, task, kind === 'choice' ? item : '分類'].join(':'))?.payload;
            if (!response) continue;
            const chosen = kind === 'choice' ? lessonChoiceAnswer(task, item, response.answer) :
                (Array.isArray(response.placements) && response.placements.find(card =>
                    card && (card.id === item || card.text === question.title)))?.category;
            groups.get(chosen)?.push(seat);
            if (seat === selectedSeat && groups.has(chosen)) selectedAnswer = chosen;
        }
        for (const seats of groups.values()) seats.sort((a, b) => a - b);
        const total = Array.from(groups.values()).reduce((sum, seats) => sum + seats.length, 0);
        get('stats-count').textContent = '已作答 ' + total + ' 人，未作答 ' + (lessonSeats.length - total) + ' 人。比例以已作答人數為分母。';
        get('stats-correct').hidden = !isChoice;
        const correct = isChoice && question.options.find(option => lessonChoiceCorrect(question.task, question.item, option));
        if (isChoice) {
            const seats = groups.get(correct) || [];
            get('stats-accuracy').textContent = '答對率 ' + percent(seats.length, total) + '（' + seats.length + '／' + total + ' 人）';
            get('stats-correct-seats').textContent = '答對座號：' + seatList(seats);
        }
        const selection = get('stats-seat-answer');
        selection.hidden = selectedSeat === undefined;
        const selectionText = selection.hidden ? '' : selectedSeat + ' 號｜' +
            (selectedAnswer === undefined ? '本題尚未作答' : isChoice ? selectedAnswer : lessonCategories[selectedAnswer]);
        if (selection.textContent !== selectionText) selection.textContent = selectionText;
        list.replaceChildren();
        for (const [index, [option, seats]] of Array.from(groups).entries()) {
            const label = question.kind === 'choice' ? option : lessonCategories[option];
            const row = append(list, 'li', '');
            row.classList.toggle('stats-selected', option === selectedAnswer);
            row.style.setProperty('--option-color', colors[index]);
            const heading = append(row, 'div', '');
            heading.className = 'stats-option-heading';
            append(heading, 'strong', label + (option === correct ? '（正解）' : ''));
            append(heading, 'b', percent(seats.length, total) + ' · ' + seats.length + ' 人');
            const share = total ? seats.length / total : 0;
            const track = append(row, 'div', '');
            track.className = 'chart-track';
            track.setAttribute('aria-hidden', 'true');
            append(track, 'div', '').style.width = share * 100 + '%';
            append(row, 'p', '座號：' + seatList(seats));
        }
    }

    function renderCoins() {
        if (coinResults.hidden) return;
        const scores = Array.from(submissions, ([seat, answers]) => ({
            seat, coins: lessonCoinTotals(answers).reduce((sum, count) => sum + count, 0)
        })).sort((a, b) => b.coins - a.coins || a.seat - b.seat);
        const winners = scores.slice(0, 3);
        const rankingKey = winners.map(({ seat, coins }) => seat + ':' + coins).join('|');
        if (rankingKey !== currentRanking) {
            currentRanking = rankingKey;
            const ranking = get('coin-ranking');
            ranking.replaceChildren();
            winners.forEach(({ seat, coins }, index) => {
                const row = append(ranking, 'li', '');
                row.className = 'ranking-card ranking-place-' + (index + 1);
                append(row, 'span', ['🏆', '🥈', '🥉'][index]).setAttribute('aria-hidden', 'true');
                append(row, 'strong', ['冠軍', '亞軍', '季軍'][index]);
                append(row, 'b', seat + ' 號');
                append(row, 'small', coins + ' 枚金幣');
            });
        }
        get('ranking-empty').hidden = scores.length > 0;
        const coinsBySeat = new Map(scores.map(({ seat, coins }) => [seat, coins]));
        const rosterKey = rosterSeats.map(seat => coinsBySeat.get(seat) ?? 0).join('|');
        if (rosterKey !== currentRoster) {
            currentRoster = rosterKey;
            const roster = get('coin-roster');
            roster.replaceChildren();
            for (const seat of rosterSeats) {
                const row = append(roster, 'li', '');
                append(row, 'strong', seat + ' 號');
                append(row, 'span', (coinsBySeat.get(seat) ?? 0) + ' 枚');
            }
        }
    }

    function showCoins(visible) {
        clearTimeout(celebrationTimer);
        celebration.replaceChildren();
        coinResults.hidden = !visible;
        coinToggle.setAttribute('aria-expanded', String(visible));
        if (visible) {
            currentRanking = undefined;
            renderCoins();
        }
    }
    coinToggle.addEventListener('click', () => {
        showCoins(coinResults.hidden);
        if (coinResults.hidden) return;
        void playCoinReveal();
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        const festiveColors = ['#ffd451', '#e45b6b', '#50b9ad', '#9a77d7', '#ff923a'];
        for (let i = 0; i < 36; i++) {
            const chip = append(celebration, 'span', '');
            chip.className = 'coin-confetti';
            chip.style.left = (i * 100 / 36) + '%';
            chip.style.backgroundColor = festiveColors[i % festiveColors.length];
            chip.style.animationDelay = (i % 7) * .09 + 's';
            chip.style.setProperty('--drift', ((i % 9) - 4) * 13 + 'px');
        }
        for (const side of ['left', 'right']) {
            const burst = append(celebration, 'div', '');
            burst.className = 'coin-firework coin-firework-' + side;
            for (let i = 0; i < 12; i++) {
                const spark = append(burst, 'i', '');
                const angle = i * Math.PI / 6;
                spark.style.setProperty('--x', Math.cos(angle) * 80 + 'px');
                spark.style.setProperty('--y', Math.sin(angle) * 80 + 'px');
                spark.style.color = festiveColors[i % festiveColors.length];
            }
        }
        celebrationTimer = setTimeout(() => celebration.replaceChildren(), 2400);
    });

    function update(events) {
        submissions = new Map();
        for (const event of events) {
            if (!lessonSeats.includes(event.seat)) continue;
            if (!submissions.has(event.seat)) submissions.set(event.seat, new Map());
            submissions.get(event.seat).set([event.kind, event.task, event.item].join(':'), event);
        }
        renderCoins();
        renderChart();
    }

    const toggle = get('show-stats');
    function showStats(visible) {
        panel.hidden = !visible;
        get('overview-content').hidden = visible;
        toggle.setAttribute('aria-expanded', String(visible));
        toggle.textContent = visible ? '回全班進度' : '選項統計';
        if (visible) renderChart();
    }
    toggle.addEventListener('click', () => {
        showStats(panel.hidden);
        if (!panel.hidden) taskButtons.find(button => Number(button.dataset.task) === task)?.focus();
    });
    for (const button of taskButtons) button.addEventListener('click', () => {
        task = Number(button.dataset.task);
        kind = 'choice';
        selectQuestions();
    });
    for (const button of kindButtons) button.addEventListener('click', () => {
        kind = button.dataset.kind;
        selectQuestions();
    });
    previous.addEventListener('click', () => { picker.selectedIndex--; renderChart(); });
    next.addEventListener('click', () => { picker.selectedIndex++; renderChart(); });
    picker.addEventListener('change', renderChart);
    selectQuestions();
    return {
        update,
        selectSeat(seat) {
            selectedSeat = seat;
            renderChart();
            return !panel.hidden;
        },
        reset() {
            showStats(false);
            showCoins(false);
            get('coin-ranking').replaceChildren();
            get('coin-roster').replaceChildren();
            currentRoster = undefined;
            selectedSeat = undefined;
        }
    };
}

