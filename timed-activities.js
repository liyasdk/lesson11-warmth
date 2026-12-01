
const lessonTimers = new Map();
const lessonChoiceIndices = [0, 0, 0, 0];
const byId = id => document.getElementById(id);

function runLessonTimer(id, seconds, finish) {
    const previous = lessonTimers.get(id);
    if (previous) clearInterval(previous.interval);
    const demo = window.lessonTest;
    const timer = { expires: demo ? Infinity : Date.now() + seconds * 1000, done: false };
    lessonTimers.set(id, timer);
    const display = byId(id);
    function complete() {
        if (timer.done) return;
        timer.done = true;
        clearInterval(timer.interval);
        display.textContent = demo ? '已收卷' : '倒數結束';
        finish();
    }
    if (demo) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tap-btn ml-3 rounded-xl bg-[#245e55] px-4 py-2 text-white';
        button.textContent = '立即收卷';
        button.onclick = complete;
        display.replaceChildren('100 號示範・不計時', button);
        return;
    }
    function tick() {
        const remaining = Math.max(0, Math.ceil((timer.expires - Date.now()) / 1000));
        if (remaining) {
            display.textContent = '剩餘 ' + Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
        } else {
            complete();
        }
    }
    timer.interval = setInterval(tick, 200);
    tick();
}

function updateAllCoinsSummary() {
    const totals = lessonCoinTotals(lessonAnswers);
    const total = totals.reduce((sum, value) => sum + value, 0);
    for (const id of ['globalTotalCoinsDisplay', 'modalGrandCoins', 'summaryGrandTotalCoins']) {
        byId(id).textContent = total;
    }
    for (const task of [1, 2, 3]) {
        for (const id of ['hub-g' + task + '-badge', 'modalG' + task + 'Coin', 'summaryG' + task + 'Coins']) {
            byId(id).textContent = '🪙 ' + totals[task] + ' 枚';
        }
    }
    byId('savedReflectionCoinTag').textContent = '🪙 三關累計總金幣：' + total + ' 枚';
    byId('modalCheerText').textContent = '選擇題答對得 1 枚，句卡分類全部完成得 3 枚。';
}

function renderLessonChoice(task, index) {
    lessonChoiceIndices[task] = index;
    const dual = task === 3;
    const prefix = 'g' + task + '-comp';
    const questions = dual ? dualQuizQuestions : taskCompQuestions[task];
    const question = questions[index];
    const title = question.q || question.question;
    const options = byId(dual ? 'optionsContainer' : prefix + 'Options');
    const message = byId(dual ? 'quizFeedbackTitle' : prefix + 'FbTitle');
    const next = byId(dual ? 'nextStageBtn' : prefix + 'NextBtn');
    const progress = '第 ' + (index + 1) + ' / ' + questions.length + ' 題';
    byId(dual ? 'quizProgressBadge' : prefix + 'Badge').textContent = progress;
    byId(dual ? 'questionTitle' : prefix + 'QTitle').textContent = title;
    message.textContent = window.lessonTest ? '選好答案後，可立即收卷。' : '選好答案後，請等倒數結束。';
    const feedback = byId(dual ? 'quizFeedbackDetail' : prefix + 'FbDetail');
    feedback.textContent = '';
    next.disabled = true;
    next.textContent = index < questions.length - 1 ? '下一題' : dual ? '查看金幣總結' : '進入句子分類';

    if (dual) {
        byId('quizProgressBar').style.width = ((index + 1) / questions.length * 100) + '%';
        byId('stageTag').textContent = question.tag;
        byId('stageTag').className = question.tagColor + ' text-white rounded-full px-3 py-1 font-bold';
        byId('questionEvidenceBox').replaceChildren(...[question.evidenceA, question.evidenceB].map(text => {
            const paragraph = document.createElement('p');
            paragraph.innerHTML = text;
            paragraph.className = 'rounded-xl bg-white p-3';
            return paragraph;
        }));
    }

    const correct = question.correct ?? question.correctIndex;
    const shuffled = question.displayOptions.map((answer, option) => ({ answer, option }));
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const item = lessonChoiceItem(index, task);
    const saved = lessonAnswers.get('choice:' + task + ':' + item);
    const savedAnswer = lessonChoiceAnswer(task, item, saved?.payload.answer);
    let selected = shuffled.find(entry => entry.answer === savedAnswer);
    options.replaceChildren();
    function markSelection() {
        Array.from(options.children).forEach((button, i) => {
            const chosen = shuffled[i] === selected;
            button.setAttribute('aria-pressed', String(chosen));
            button.style.backgroundColor = chosen ? '#e1efe8' : '';
            button.style.borderColor = chosen ? '#42775d' : '';
        });
    }
    shuffled.forEach((entry, displayIndex) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tap-btn rounded-2xl border-2 border-[#dfd0b8] bg-white p-4 text-left font-bold';
        button.textContent = 'ABCD'[displayIndex] + '. ' + entry.answer;
        button.onclick = () => {
            if (Date.now() >= lessonTimers.get('timer-' + task).expires) return;
            selected = entry;
            markSelection();
            message.textContent = window.lessonTest ? '已選答案，可點「立即收卷」。' : '已選答案，倒數結束前可更改。';
        };
        options.append(button);
    });
    markSelection();
    runLessonTimer('timer-' + task, 30, () => {
        for (const button of options.children) button.disabled = true;
        const isCorrect = selected?.option === correct;
        if (selected) {
            recordAnswer('choice', task, item, {
                question: title, answer: selected.answer, correct: isCorrect, total: questions.length
            });
            updateAllCoinsSummary();
        }
        message.textContent = !selected ? '本題未作答。' :
            isCorrect ? '答對了，獲得 1 枚金幣。' : '這題答錯，沒有獲得金幣。';
        feedback.textContent = '正確答案：' + question.displayOptions[correct] + '。' +
            (question.explain || question.explanation);
        next.disabled = false;
    });
}

function nextTaskCompQ(task) {
    advanceLessonChoice(task);
}

function nextDualQuestion() {
    advanceLessonChoice(3);
}

function advanceLessonChoice(task) {
    const timer = lessonTimers.get('timer-' + task);
    if (!timer?.done || timer.advanced) return;
    timer.advanced = true;
    const index = lessonChoiceIndices[task] + 1;
    const questions = task === 3 ? dualQuizQuestions : taskCompQuestions[task];
    if (index < questions.length) {
        renderLessonChoice(task, index);
    } else if (task === 3) {
        byId('quizCardContainer').classList.add('hidden');
        byId('quizSummaryContainer').classList.remove('hidden');
        byId('quizSummaryContainer').classList.add('flex');
        updateAllCoinsSummary();
        byId('quiz-summary-title').focus();
    } else {
        byId('g' + task + '-compQuiz').classList.add('hidden');
        byId('g' + task + '-compQuiz').classList.remove('flex');
        byId('g' + task + '-main').classList.remove('hidden');
        byId('g' + task + '-main').classList.add('flex');
        resetSingleGame(task);
        const saved = lessonAnswers.get('classification:' + task + ':分類')?.payload.placements;
        for (const entry of Array.isArray(saved) ? saved : []) {
            const card = singleGameCards[task].find(item => item.id === entry?.id || item.text === entry?.text);
            if (!card || !Object.hasOwn(lessonCategories, entry?.category)) continue;
            document.querySelector('.cat-box[data-game="' + task + '"][data-category="' +
                entry.category + '"] .target-slot').append(byId(card.id));
        }
        runLessonTimer('classification-timer-' + task, 90, () => finishClassification(task));
    }
}

function finishClassification(task) {
    singleState[task].classificationDone = true;
    clearCardSelection(task);
    byId('shuffle-' + task).disabled = true;
    const placements = singleGameCards[task].flatMap(card => {
        const category = byId(card.id).closest('.cat-box')?.dataset.category;
        return category ? [{ id: card.id, text: card.text, category }] : [];
    });
    const total = singleGameCards[task].length;
    if (placements.length || lessonAnswers.has('classification:' + task + ':分類')) {
        recordAnswer('classification', task, '分類', {
            placements, total
        });
    }
    const coins = lessonClassificationCoins(task, placements);
    byId('g' + task + '-feedback').textContent = '已收卷。完成 ' + placements.length +
        ' 張卡片，獲得 ' + coins + ' 枚金幣。';
    byId('g' + task + '-score').textContent = placements.length + ' / ' + total;
    byId('g' + task + '-coin').textContent = '🪙 ' + coins;
    byId('classification-next-' + task).hidden = false;
    updateAllCoinsSummary();
}

function startLessonReflection() {
    const summary = byId('quizSummaryContainer');
    if (summary.classList.contains('hidden') || lessonTimers.has('reflection-timer')) return;
    const page = byId('reflectionPage');
    const input = byId('reflectionInput');
    const count = byId('reflection-count');
    const chineseCharacters = () => (input.value.match(/\p{Script=Han}/gu) || []).length;
    const updateCount = () => { count.textContent = '已寫 ' + chineseCharacters() + ' 個中文字'; };

    summary.classList.remove('flex');
    summary.classList.add('hidden');
    page.classList.remove('hidden');
    page.classList.add('flex');
    input.value = (lessonAnswers.get('reflection:3:心得')?.payload.answer || '')
        .replace(/^我覺得溫暖是[：:，、\s]*/, '');
    input.addEventListener('input', updateCount);
    updateCount();
    if (window.lessonTest) {
        byId('reflection-help').textContent = '空格裡至少寫 6 個中文字，其他想法可以口頭補充。完成後點「立即收卷」。';
    }
    byId('reflection-title').focus();

    runLessonTimer('reflection-timer', 180, () => {
        input.readOnly = true;
        saveReflection(input.value.trim(), chineseCharacters());
    });
}

function saveReflection(answer, characterCount) {
    const valid = characterCount >= 6;
    if (valid) recordAnswer('reflection', 3, '心得', { answer });
    updateAllCoinsSummary();
    byId('savedReflectionQuote').textContent = valid
        ? '已送出：我覺得溫暖是' + answer
        : '時間到。填寫少於 6 個中文字，本次未送出。';
    byId('savedReflectionDisplay').classList.remove('hidden');
    if (valid) byId('reflection-success').classList.remove('hidden');
}

