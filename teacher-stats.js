
function createLessonStatistics(get, append) {
    const picker = get('stats-question');
    const panel = get('stats-panel');
    const colors = ['#246a62', '#9f512e', '#445dab', '#774784', '#94630e'];
    let submissions = new Map();
    let currentRanking = '';

    for (const [index, question] of lessonQuestions.entries()) {
        const label = '任務 ' + question.task + '｜' +
            (question.kind === 'choice' ? '第 ' + lessonChoiceNumber(question.item) + ' 題｜' : '分類｜');
        picker.add(new Option(label + question.title, index));
    }

    function renderChart() {
        if (panel.hidden) return;
        const question = lessonQuestions[Number(picker.value)];
        const list = get('stats-options');
        const groups = new Map(question.options.map(option => [option, []]));
        for (const [seat, answers] of submissions) {
            const { task, kind, item } = question;
            const response = answers.get([kind, task, kind === 'choice' ? item : '分類'].join(':'))?.payload;
            if (!response) continue;
            const chosen = kind === 'choice' ? lessonChoiceAnswer(task, item, response.answer) :
                (Array.isArray(response.placements) && response.placements.find(card =>
                    card && (card.id === item || card.text === question.title)))?.category;
            groups.get(chosen)?.push(seat);
        }
        const total = Array.from(groups.values()).reduce((sum, seats) => sum + seats.length, 0);
        get('stats-count').textContent = '已作答 ' + total + ' 人，未作答 ' + (lessonSeats.length - total) + ' 人';
        list.replaceChildren();
        for (const [index, [option, seats]] of Array.from(groups).entries()) {
            const label = question.kind === 'choice' ? option : lessonCategories[option];
            const row = append(list, 'li', '');
            row.style.setProperty('--option-color', colors[index]);
            append(row, 'strong', label + '（' + seats.length + ' 人）');
            const share = total ? seats.length / total : 0;
            const track = append(row, 'div', '');
            track.className = 'chart-track';
            track.setAttribute('aria-hidden', 'true');
            append(track, 'div', '').style.width = share * 100 + '%';
            append(row, 'p', seats.length ? '座號 ' + seats.sort((a, b) => a - b).join('、') : '目前無人選擇');
        }
    }

    function update(events) {
        submissions = new Map();
        for (const event of events) {
            if (!lessonSeats.includes(event.seat)) continue;
            if (!submissions.has(event.seat)) submissions.set(event.seat, new Map());
            submissions.get(event.seat).set([event.kind, event.task, event.item].join(':'), event);
        }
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
        renderChart();
    }

    get('show-stats').addEventListener('click', event => {
        panel.hidden = !panel.hidden;
        event.currentTarget.setAttribute('aria-expanded', String(!panel.hidden));
        if (!panel.hidden) {
            renderChart();
            panel.scrollIntoView({ block: 'start' });
            picker.focus({ preventScroll: true });
        }
    });
    picker.addEventListener('change', renderChart);
    return { update };
}

