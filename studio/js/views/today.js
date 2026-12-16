/* ==========================================================================
   views/today.js — BUGÜN: TEK KARAR EKRANI
   Kullanıcı bu ekranda ne çalışacağına karar vermez; koç karar verir ve
   gerekçesini söyler. Seçenekler ikincil kalır.
   ========================================================================== */
/* © 2026 Yusuf GÜNAY — Tüm Hakları Saklıdır / All Rights Reserved.
   Bu dosya YDS projesinin tescilli kaynak kodudur. İzinsiz kopyalama, türetme
   veya yeniden yayınlama yasaktır. Lisans: depo kökündeki LICENSE dosyası. */

import { esc, $, pct } from '../ui.js';
import { subjectName, topicById, aiQuestions, pastExamQuestions } from '../data.js';
import { daysLeft, streak, lastExam, PASS_CORRECT, state, examDateLabel, examTimeLabel, examGateLabel, ydsScore, ydsLevel, targetScore, EXAM_SESSION, upcomingSessions } from '../store.js';
import { nextAction, srsSummary, allSubjectMastery,
  MASTERY_LABEL, bleedingTopics, bleedingTags, dueQuestions,
  examGap, worstExamSubjects, answerQualitySignals } from '../engine.js';
import { rota } from '../rota.js';
import { koc } from '../koc.js';
import { active as examActive } from './exam.js';
import { adhdSettings } from '../adhd.js';
import { getCachedCoachNote, fetchCoachTasksFromDrive } from '../vault-client.js';

let coachRefreshAttempted = false;

export function render() {
  const host = $('#view-today');
  if (!host) return;

  const r = rota({ examActive: examActive() });
  const k = koc();
  const srs = srsSummary();
  const d = daysLeft();
  const st = streak();
  const ex = lastExam();
  const nextDue = nextDueDate();
  const bleeding = bleedingTopics(5);
  const bleedingT = bleedingTags(6);
  const mastery = allSubjectMastery().filter(s => s.pool > 0);

  const auto = mastery.filter(s => s.mastery.state === 'auto').length;
  const effort = mastery.filter(s => s.mastery.state === 'effort').length;
  const untouched = mastery.filter(s => s.mastery.state === 'none').length;

  // Deneme teşhisi — ham veriden, bayat /api/profil'e bağlı değil.
  const gap = examGap();
  const worst = worstExamSubjects(5);
  const sig = answerQualitySignals();

  const aiCount = aiQuestions().length;
  const realCount = pastExamQuestions().length;

  // SON DÖRT GÜN (23 Eylül 2026): ekranda yalnız rota ve üç sayı kalır.
  // Aşağıdaki panoların (kanayan konular, etiketler, ders listesi, teşhis)
  // hepsi 2-4 cevaplık örneklemlerden "%100 hata" üretiyordu ve her biri
  // rotadan sapan bir düğme taşıyordu. Zayıf konular artık rotada "Konu ödevi"
  // olarak geliyor; ders seçimi akışın karma motorunda.
  if (r.D >= 0 && r.D <= 4) {
    host.innerHTML = `
    <div class="wrap">
      ${rotaHTML(r, k)}
      <div class="grid grid-3" style="margin-top:1.25rem">
        <div class="metric">
          <div class="metric-k">${esc(EXAM_SESSION.ad)} · kalan</div>
          <div class="metric-v">${d}<span style="font-size:0.85rem;font-weight:600"> gün</span></div>
          <div class="metric-n">${examDateLabel()} · ${examTimeLabel()} · binaya ${examGateLabel()}'a kadar</div>
        </div>
        <div class="metric">
          <div class="metric-k">Bugün çözülen</div>
          <div class="metric-v">${r.bugun.toplam}<span style="font-size:0.85rem;font-weight:600;color:var(--ink-3)"> soru</span></div>
          <div class="metric-n">${r.bugun.toplam ? `${r.bugun.dogru} doğru · ${pct((r.bugun.dogru / r.bugun.toplam) * 100)}` : 'henüz başlamadın'} · deneme hariç</div>
        </div>
        <div class="metric">
          <div class="metric-k">Son deneme</div>
          <div class="metric-v" style="${ex ? (ex.pass ? 'color:var(--ok)' : 'color:var(--no)') : 'color:var(--ink-3)'}">${ex ? ex.correct : '–'}<span style="font-size:0.85rem;font-weight:600;color:var(--ink-3)"> / ${PASS_CORRECT} doğru</span></div>
          <div class="track ${ex && ex.pass ? 'ok' : 'no'}"><i style="width:${ex ? Math.min(100, (ex.correct / PASS_CORRECT) * 100) : 0}%"></i></div>
          <div class="metric-n">${ex ? `${new Date(ex.at).toLocaleDateString('tr-TR')}${ex.durationMs ? ` · ${Math.round(ex.durationMs / 60000)} dk kullandın` : ''}` : 'henüz deneme çözülmedi'}</div>
        </div>
      </div>
      ${r.D === 0 ? '' : `<details class="today-serbest" style="margin-top:1.25rem">
        <summary class="section-label" style="cursor:pointer">Rotanın dışında çalışmak istersen</summary>
        <div class="btn-row" style="margin-top:0.6rem">
          <button class="btn btn-2 btn-s" data-act="start-spark">5 soruluk ısınma</button>
          <button class="btn btn-2 btn-s" data-act="practice-pastexam">Arşiv soruları · ${realCount}</button>
          <button class="btn btn-2 btn-s" data-act="start-deadlines">Kelime ve Phrasals · 20</button>
          <button class="btn btn-2 btn-s" data-act="practice-core-karma">Karma akış</button>
          <button class="btn btn-2 btn-s" data-act="go-exam">Deneme sayfası</button>
        </div>
      </details>`}
    </div>`;
    return;
  }

  const cleanMode = adhdSettings().cleanToday;
  const detailsBody = `
      <div class="grid grid-3" style="margin-top:1rem">
        <div class="metric">
          <div class="metric-k">Tekrar sırası</div>
          <div class="metric-v" style="${srs.due ? 'color:var(--warn)' : ''}">${srs.due}</div>
          <div class="metric-n">${srs.tracked} soru takipte · ${srs.graduated} oturdu${srs.struggling ? ` · ${srs.struggling} inatçı` : ''}</div>
          ${srs.due
            ? `<button class="btn btn-s" style="margin-top:0.5rem;width:100%"
                 data-act="review-due" data-count="${Math.min(srs.due, 20)}">Tekrarları çöz (${Math.min(srs.due, 20)})</button>`
            : (srs.tracked
                ? `<div class="metric-n" style="margin-top:0.4rem">${nextDue ? `sıradaki tekrar ${nextDue}` : 'bekleyen tekrar yok'}</div>`
                : `<div class="metric-n" style="margin-top:0.4rem">henüz tekrar kaydı yok</div>`)}
        </div>
        <div class="metric">
          <div class="metric-k">Otomatikleşen ders</div>
          <div class="metric-v" style="color:var(--ok)">${auto}<span style="font-size:0.85rem;font-weight:600;color:var(--ink-3)"> / ${mastery.length}</span></div>
          <div class="metric-n">${effort} gelişiyor · ${untouched} yeni</div>
        </div>
        <div class="metric">
          <div class="metric-k">Çalışma ritmi</div>
          <div class="metric-v">${st}<span style="font-size:0.85rem;font-weight:600"> gün</span></div>
          <div class="metric-n">${st >= 3 ? 'ritim oturuyor' : '5 soruyla ritmi başlat'}</div>
        </div>
      </div>

      ${diagnosisHTML(gap, worst, sig)}

      ${bleeding.length ? `
        <div class="section-label">En yüksek getirili konular · hızlı net kazancı</div>
        ${bleeding.map(b => `
          <div class="subj">
            <div>
              <div class="subj-name">${esc(b.topic.title.replace(/^\s*\d+\.\s*/, ''))}</div>
              <div class="subj-meta">${esc(subjectName(b.topic.subjectId))} · ${b.wrong}/${b.n} tekrar bekliyor</div>
            </div>
            <div class="subj-right">
              <span class="chip amber">${b.wrong} açık</span>
              <button class="btn btn-2 btn-s" data-act="go-flow-topic" data-topic="${esc(b.topicId)}">Konuyu oku</button>
            </div>
          </div>`).join('')}` : ''}

      ${bleedingT.length ? `
        <div class="section-label">Öncelikli etiketler · senin verinden</div>
        ${bleedingT.map(b => `
          <div class="subj">
            <div>
              <div class="subj-name">${esc(b.tag)}</div>
              <div class="subj-meta">${b.wrong}/${b.n} tekrar bekliyor</div>
            </div>
            <div class="subj-right">
              <span class="chip amber">${b.wrong} açık</span>
            </div>
          </div>`).join('')}` : ''}

      <div class="section-label">Hedef YDS düzeyi</div>
      <div class="btn-row" style="margin-bottom:0.5rem">
        ${[70, 80, 90].map(sc => {
          const on = targetScore() === sc;
          const need = Math.round(sc / 1.25);
          return `<button class="btn ${on ? '' : 'btn-2'} btn-s" data-act="set-target-score" data-score="${sc}">${sc} puan · Düzey ${ydsLevel(sc)} (${need} doğru)</button>`;
        }).join('')}
      </div>

      <div class="section-label">Serbest çalışma</div>
      <div class="btn-row">
        <button class="btn btn-2 btn-s" data-act="start-spark">5 soruluk ısınma</button>
        <button class="btn btn-2 btn-s" data-act="practice-pastexam">Arşiv soruları · ${realCount}</button>
        <button class="btn btn-2 btn-s" data-act="start-deadlines">Kelime ve Phrasals · 20</button>
        <button class="btn btn-2 btn-s" data-act="practice-core-karma">Karma akış</button>
        <button class="btn btn-2 btn-s" data-act="go-exam">Deneme sayfası</button>
      </div>

      <div class="section-label">Dersler · otomatikleşme durumu</div>
      ${renderSubjects(mastery)}`;

  host.innerHTML = `
    <div class="wrap">
      ${rotaHTML(r, k)}
      ${coachNoteHTML()}

      <div class="grid grid-3" style="margin-top:1.25rem">
        <div class="metric">
          <div class="metric-k">${esc(EXAM_SESSION.ad)} · kalan</div>
          <div class="metric-v">${d}<span style="font-size:0.85rem;font-weight:600"> gün</span></div>
          <div class="metric-n">${examDateLabel()} · ${examTimeLabel()}</div>
        </div>
        <div class="metric">
          <div class="metric-k">Bugün çözülen</div>
          <div class="metric-v">${r.bugun.toplam}<span style="font-size:0.85rem;font-weight:600;color:var(--ink-3)"> soru</span></div>
          <div class="metric-n">${r.bugun.toplam ? `${r.bugun.dogru} doğru · ${pct((r.bugun.dogru / r.bugun.toplam) * 100)}` : '5 soruyla başla, gerisi gelir'}</div>
          <div class="metric-n">deneme cevapları hariç</div>
        </div>
        <div class="metric">
          <div class="metric-k">Son deneme · hedef ${targetScore()} (${ydsLevel(targetScore())})</div>
          <div class="metric-v" style="${ex ? (ydsScore(ex.correct) >= targetScore() ? 'color:var(--ok)' : ex.pass ? 'color:var(--accent)' : 'color:var(--no)') : 'color:var(--ink-3)'}">${ex ? `${ydsScore(ex.correct)}<span style="font-size:0.8rem;font-weight:600;color:var(--ink-3)"> · ${ydsLevel(ydsScore(ex.correct))}</span>` : '–'}</div>
          <div class="track ${ex && ydsScore(ex.correct) >= targetScore() ? 'ok' : ex && ex.pass ? 'ok' : 'no'}"><i style="width:${ex ? Math.min(100, (ydsScore(ex.correct) / targetScore()) * 100) : 0}%"></i></div>
          <div class="metric-n">${ex ? `${ex.net} net · baraj ${PASS_CORRECT} · ${new Date(ex.at).toLocaleDateString('tr-TR')}` : 'henüz deneme çözülmedi'}</div>
        </div>
      </div>

      ${cleanMode
        ? `<details class="today-details" style="margin-top:1.25rem">
            <summary class="today-details-sum">
              <span>Ayrıntılı analiz, serbest çalışma ve tüm dersler</span>
              <span class="hint">${srs.due ? `${srs.due} tekrar · ` : ''}${mastery.length} soru tipi</span>
            </summary>
            <div class="today-details-body">${detailsBody}</div>
          </details>`
        : detailsBody}
    </div>`;
}

/**
 * Hedefin nereden geldiğini yazar. Sessiz kalmak yanlış olurdu: ekranda
 * "0 / 50" görüp koçun 200 soru taahhüdünü hatırlayan kullanıcı hangisinin
 * doğru olduğunu bilemez. Sayıyı gösterdiğimiz gibi kaynağını da söylüyoruz.
 */
/**
 * GÜNÜN ROTASI — Bugün ekranının kahramanı.
 * Karar rota.js'te verilir; burası yalnız çizer. Üstte sıradaki adım ve
 * gerekçesi, altta günün tamamı. Her satırın kendi düğmesi var: sıraya uymak
 * zorunlu değil, ama önerilen yol hep en üstte duruyor.
 */
const GUN_ADI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

function rotaHTML(r, k) {
  if (r.kart && (r.kart.tur === 'sinav' || r.kart.tur === 'bitti')) return sinavKarti(r);

  const s = r.simdi;
  const sirali = r.adimlar.filter(a => !a.bilgi && !a.istege && !a.sinirsiz);
  const isabet = r.bugun.toplam ? Math.round((r.bugun.dogru / r.bugun.toplam) * 100) : 0;

  const sparkCta = r.bugun.toplam === 0
    ? `<button class="btn adhd-spark-btn" data-act="start-spark" title="Göreve başlama eşiğini düşüren 5 soruluk parçasız ısınma (~4 dk)">5 soruyla başla · 4 dk</button>`
    : (s && s.tur === 'deneme'
        ? `<button class="btn btn-2" data-act="start-spark" title="Denemeden önce 5 soruluk kısa ısınma">Önce 5 soruyla ısın</button>`
        : '');

  let kicker, title, why, cta;
  if (!s) {
    // Sınırlı adımların hepsi bitti: kahraman akış. Tavan yok, gün bir sayıyla bitmez.
    const ak = r.adimlar.find(a => a.tur === 'akis');
    kicker = 'Liste bitti · akış açık';
    title = r.bugun.toplam ? `Bugün ${r.bugun.toplam} soru · isabet %${isabet}` : 'Akışa gir';
    why = ak ? ak.neden : 'Karışık, sınav biçiminde ve sonu yok.';
    cta = sparkCta + '<button class="btn" data-act="rota-go" data-step="akis">Akışa devam et</button>';
  } else {
    const no = sirali.indexOf(s) + 1;
    const kalan = s.plan - s.yapilan;
    kicker = s.sinirsiz ? 'Sırada' : `Sırada · ${no > 0 ? no : 1} / ${Math.max(1, sirali.length)}${s.tur === 'konu' ? ' · konu onarımı' : ''}`;
    title = s.tur === 'deneme' || s.sinirsiz ? s.baslik : `${s.baslik} · ${kalan} ${s.birim || 'soru'}`;
    why = s.neden;
    cta = sparkCta
      + (s.topicId ? `<button class="btn btn-2" data-act="go-flow-topic" data-topic="${esc(s.topicId)}">Önce konuyu oku</button>` : '')
      + `<button class="btn${r.bugun.toplam === 0 ? ' btn-2' : ''}" data-act="rota-go" data-step="${esc(s.id)}">${esc(s.cta)}</button>`
      + (s.saat ? `<span class="hint" style="margin:0">önerilen başlangıç ${esc(s.saat)}</span>` : '');
  }

  const satirlar = r.adimlar.map(a => {
    const st = a.bilgi ? 'info' : a.bitti ? 'done' : a === s ? 'now' : 'todo';
    const sayi = a.bilgi ? ''
      : a.tur === 'deneme' ? (a.bitti ? 'bitti' : '80 soru')
        : a.sinirsiz ? `bugün ${a.yapilan} · sınırsız`
          : `${a.yapilan} / ${a.plan}`;
    const btn = a.bilgi || a.bitti || a === s ? ''
      : `<button class="btn btn-2 btn-s" data-act="rota-go" data-step="${esc(a.id)}">${a.sinirsiz ? 'Aç' : 'Başla'}</button>`;
    const alt = a.bilgi ? `<div class="rota-meta">${esc(a.neden)}</div>`
      : a.alt ? `<div class="rota-meta">${esc(a.alt)}</div>` : '';
    return `<div class="rota-row ${st}">
        <span class="rota-dot" aria-hidden="true"></span>
        <div class="rota-main"><div class="rota-name">${esc(a.baslik)}</div>${alt}</div>
        <div class="rota-count">${esc(sayi)}</div>
        <div class="rota-act">${btn}</div>
      </div>`;
  }).join('');

  const gunAdi = GUN_ADI[new Date(r.today + 'T12:00:00Z').getUTCDay()];
  const yuzde = r.toplamPlan ? Math.min(100, Math.round((r.toplamYapilan / r.toplamPlan) * 100)) : 0;
  const denemeVar = (r.adimlar || []).some(a => a.tur === 'deneme' && !a.bitti);

  return `
    <div class="hero rota-hero">
      <div class="hero-kicker">${esc(kicker)}</div>
      <div class="hero-title">${esc(title)}</div>
      <p class="hero-why">${esc(why)}</p>
      <div class="hero-main-cta">${cta}</div>

      ${kocHTML(k, denemeVar)}

      <div class="rota">
        <div class="rota-head">
          <span>Günün rotası · ${gunAdi} · sınava ${r.D} gün</span>
          <span>liste ${r.toplamYapilan} / ${r.toplamPlan}</span>
        </div>
        <div class="track" style="margin:0.2rem 0 0.6rem"><i style="width:${yuzde}%"></i></div>
        ${satirlar}
        <div class="rota-foot">Liste bittiğinde akış açık kalır, sonu yok. Kâğıtta çözdüklerin bu sayılara girmez.</div>
      </div>
    </div>`;
}

/**
 * KOÇ · GÜNÜN HEDEFİ — rota kahramanının içinde, rota listesinin üstünde.
 */
function kocHTML(k, denemeVar) {
  if (!k || !k.D) return '';
  const hedef = k.hedef || 0;
  const done = k.todayDone || 0;
  const kalan = Math.max(0, hedef - done);
  const yuzde = hedef ? Math.min(100, Math.round((done / hedef) * 100)) : 0;
  const tamam = hedef > 0 && done >= hedef;
  const unseen = (k.unseenReal || 0) + (k.unseenDeneme || 0);
  const pencere = Math.max(1, Math.min(k.D, 14));
  const ham = (k.yeniGun || 0) + (k.tekrarGun || 0);
  const sonHafta = k.sonHafta === true;
  const yeniN = k.yeniGun || 0;
  const tekrarN = k.tekrarGun || 0;
  const uyari = !tamam && k.eksik > 0
    ? `<div class="koc-not">Kısa 5 soruluk turlarla ritim hızla toparlanır; büyük sayılara takılma.</div>`
    : '';
  const malzeme = `kalan ${unseen} çekirdek soru · sınava ${k.D} gün.`;
  let why;
  if (sonHafta) {
    why = `Son hafta: yeni soru kovalanmaz · hedef son tempoyu korumak için · yanlışlar ve kalıplar.`;
  } else if (yeniN && tekrarN) {
    why = `Günde ~${yeniN} yeni + ~${tekrarN} tekrar · ${malzeme}`;
  } else if (yeniN) {
    why = `Günde ~${yeniN} yeni · ${malzeme}`;
  } else if (tekrarN) {
    why = `Günde yalnız tekrar · ${malzeme}`;
  } else {
    why = `Kalan ${unseen} çekirdek soru · sınava ${k.D} gün.`;
  }
  const denemeNotu = denemeVar
    ? `<div class="koc-exam">Bugün tam deneme var (80 soru) · bu hedef deneme dışı çalışma içindir.</div>`
    : '';
  const mathLines = sonHafta
    ? [
        `Son hafta: yeni soru 0; hedef = tempo × 1,15 → 10'a yuvarlanınca ${hedef}.${k.tempo > 0 ? '' : ' Tempo henüz ölçülmedi, taban 40.'}`,
        `Vadesi gelen ${k.dueCount} tekrar bilgi olarak duruyor (${pencere} güne yayılırsa günde ~${k.tekrarGun}); hedefe eklenmiyor.`,
        `Son 7 günün temposu günde ~${k.tempo} soru${k.tempoGun ? ` (${k.tempoGun} aktif gün)` : ' (henüz ölçüm yok)'} · tam deneme ${k.denemeAraligi} günde bir.`,
        `Bu bir öneri; akışı kilitlemez. Hedefi aşarsan akış açık kalır.`
      ]
    : [
        `Kalan çekirdek malzeme ${k.unseenReal} + ${k.unseenDeneme} = ${unseen} soru. Sınava ${k.D} gün, haftada 6 çalışma günü → ${k.workDays} gün → günde ~${k.yeniGun} yeni soru.`,
        `Vadesi gelen ${k.dueCount} tekrar, ${pencere} güne yayılırsa günde ~${k.tekrarGun}.`,
        `${k.yeniGun} + ${k.tekrarGun} = ${ham}; 10'a yuvarlanınca hedef ${hedef}.`,
        `Son 7 günün temposu günde ~${k.tempo} soru${k.tempoGun ? ` (${k.tempoGun} aktif gün)` : ' (henüz ölçüm yok)'} · tam deneme ${k.denemeAraligi} günde bir.`,
        `Bu bir öneri; akışı kilitlemez. Hedefi aşarsan akış açık kalır.`
      ];

  return `
    <div class="koc">
      <div class="koc-head">
        <span class="koc-k">Koç · günün hedefi</span>
        ${tamam ? '<span class="koc-done">hedef tamam · akış açık</span>' : ''}
      </div>
      <div class="koc-main">
        <div class="koc-num">${hedef}</div>
        <div class="koc-side">
          <div class="koc-line">bugün ${done} yapıldı · kalan ${kalan}</div>
          <div class="track koc-track"><i style="width:${yuzde}%"></i></div>
        </div>
      </div>
      <div class="koc-why">${why}</div>
      ${denemeNotu}
      ${uyari}
      <details class="koc-det">
        <summary>bu sayı nasıl çıkıyor</summary>
        <div class="koc-math">
          ${mathLines.map(l => `<div>${l}</div>`).join('')}
        </div>
      </details>
    </div>`;
}

/** Sınav günü ve sonrası: soru yok, yalnız yapılacaklar. */
function sinavKarti(r) {
  if (r.kart.tur === 'bitti') {
    return `
    <div class="hero rota-hero">
      <div class="hero-kicker">${examDateLabel()}</div>
      <div class="hero-title">Geçmiş olsun</div>
      <p class="hero-why" style="margin-bottom:0">Sınav bitti. Bu ekranın işi de bitti; emeğin kâğıtta.</p>
    </div>`;
  }
  const nextSession = upcomingSessions().find(x => x.id !== EXAM_SESSION.id);
  const switchRow = nextSession
    ? `<div class="rota-foot" style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;flex-wrap:wrap">
         <span>Sıradaki oturuma hazırlanıyorsan hedef sınavı değiştirebilirsin.</span>
         <button class="btn btn-2 btn-s" data-act="pick-exam-session" data-id="${esc(nextSession.id)}">${esc(nextSession.ad)} oturumuna geç</button>
       </div>`
    : '';
  return `
    <div class="hero rota-hero">
      <div class="hero-kicker">Bugün · ${esc(EXAM_SESSION.ad)}</div>
      <div class="hero-title">Sınav günü</div>
      <p class="hero-why">Bugün soru çözme; bildiğin yeterli. Aşağıdakiler dışında yapılacak iş yok.</p>
      <div class="rota">
        <div class="rota-row todo"><span class="rota-dot"></span><div class="rota-main"><div class="rota-name">Sınavdan önce erkenden binada ol</div><div class="rota-meta">Sınav ${examTimeLabel()}'te başlıyor (binaya son giriş ${examGateLabel()}). Giriş saatini giriş belgendeki bilgiden bir kez daha kontrol et.</div></div><div class="rota-count"></div><div class="rota-act"></div></div>
        <div class="rota-row todo"><span class="rota-dot"></span><div class="rota-main"><div class="rota-name">Sabah son bakış: hap bilgiler</div><div class="rota-meta">Notlar içinde Oku sekmesindeki kartlara hızlıca bak. En fazla 20 dakika; yeni konu açma.</div></div><div class="rota-count"></div><div class="rota-act"><button class="btn btn-2 btn-s" data-view="notlar">Aç</button></div></div>
        <div class="rota-row todo"><span class="rota-dot"></span><div class="rota-main"><div class="rota-name">Kimlik ve sınava giriş belgesi</div><div class="rota-meta">Çıkmadan önce bir kez daha kontrol et.</div></div><div class="rota-count"></div><div class="rota-act"></div></div>
        <div class="rota-row todo"><span class="rota-dot"></span><div class="rota-main"><div class="rota-name">80 soru · 180 dakika</div><div class="rota-meta">Soru başına ~135 saniye. Takıldığını işaretle geç, ikinci turda dön; boş bırakma.</div></div><div class="rota-count"></div><div class="rota-act"></div></div>
        ${switchRow}
      </div>
    </div>`;
}

/**
 * Deneme teşhisi bloğu. Yalnızca deneme varsa çizilir. Sayılar net cinsindendir
 * ("31 net açık", "HMK −6 net") — süs değil, sınav puanına doğrudan etki.
 */
function diagnosisHTML(gap, worst, sig) {
  if (!gap) return '';
  const fastWrong = sig && sig.n >= 20 && sig.fastWrongRate >= 0.15;
  return `
    <div class="section-label">Deneme teşhisi · son ${new Date(gap.at).toLocaleDateString('tr-TR')}</div>
    <div class="card" style="margin-bottom:1rem">
      <div style="display:flex;align-items:baseline;gap:0.75rem;flex-wrap:wrap">
        <div style="font-size:1.15rem;font-weight:700;color:${gap.gap > 0 ? 'var(--no)' : 'var(--ok)'}">${gap.net} net</div>
        <div class="hint" style="margin:0">${gap.gap > 0
          ? `${PASS_CORRECT} net için <b style="color:var(--no)">${gap.gap} net açık</b>`
          : 'Barajın üstünde — güvenlik payını büyüt'}</div>
        ${gap.pace ? `<span class="chip">~${gap.pace} sn/soru</span>` : ''}
      </div>
      ${fastWrong ? `
        <div class="trap" style="margin-top:0.85rem">
          <div class="lbl">Hızlı + yanlış</div>
          <p>${sig.n} cevabın ${sig.fastWrongN} tanesi hedef sürenin altında verilip yanlış çıkmış (%${Math.round(sig.fastWrongRate * 100)}).
          Bu "bilmediğini bilmeme" sinyalidir: soru kökünü okumadan tahmin etmek. YDS'de soru başına 135 saniyeye kadar bütçen var (hedef 105 sn) — yavaşla, önce soru kökünü, NOT/EXCEPT ifadelerini ve zıtlık bağlaçlarını gör.</p>
        </div>` : ''}
      ${worst.length ? `
        <div style="margin-top:0.9rem;display:flex;flex-direction:column;gap:0.55rem">
          ${worst.map(x => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem">
              <div style="min-width:0">
                <div style="font-size:0.9rem;font-weight:600">${esc(x.name)}</div>
                <div class="hint" style="margin:0">sınavda ${x.examQ} soru · isabet %${Math.round(x.acc * 100)}${x.blank ? ` · ${x.blank} boş` : ''}</div>
              </div>
              <div style="display:flex;align-items:center;gap:0.5rem;flex-shrink:0">
                <span class="chip red">−${Math.round(x.leak * 10) / 10} net</span>
                <button class="btn btn-2 btn-s" data-act="practice-subject" data-subject="${esc(x.id)}">Çöz</button>
              </div>
            </div>`).join('')}
        </div>` : ''}
    </div>`;
}

/** Vadesi gelen yoksa: sıradaki tekrar kaç soru sonra (v3: vade soru sayacıdır, gün değil). */
function nextDueDate() {
  const n = state().answers.length;
  const rows = Object.values(state().srs || {})
    .map(r => r && r.dueN).filter(x => x != null && x > n).sort((a, b) => a - b);
  if (!rows.length) return null;
  return `${rows[0] - n} soru sonra`;
}

function renderSubjects(rows) {
  const order = { effort: 0, aware: 1, thin: 2, none: 3, auto: 4 };
  const sorted = rows.slice().sort((a, b) =>
    (order[a.mastery.state] - order[b.mastery.state]) || (b.examQ - a.examQ));

  return sorted.map(s => {
    const m = s.mastery;
    const lab = MASTERY_LABEL[m.state];
    const accTxt = m.n ? `%${Math.round(m.acc * 100)} · ${Math.round(m.medianSec)} sn` : 'veri yok';
    return `<div class="subj">
      <div>
        <div class="subj-name"><span class="dot ${lab.dot}" style="display:inline-block;margin-right:0.45rem"></span>${esc(s.name)}</div>
        <div class="subj-meta">Sınavda ${s.examQ} soru · havuzda ${s.pool} · ${accTxt}</div>
      </div>
      <div class="subj-right">
        <span class="chip ${lab.chip}">${lab.txt}</span>
        <button class="btn btn-2 btn-s" data-act="go-flow-subject" data-subject="${esc(s.id)}">Oku</button>
        <button class="btn btn-2 btn-s" data-act="practice-subject" data-subject="${esc(s.id)}">Çöz</button>
      </div>
    </div>`;
  }).join('');
}

export function currentAction() { return nextAction(); }


/** Gemini koç köprüsü: Drive'daki YDS/yds_coach_tasks.json dosyasından günlük notu çizer. */
function coachNoteHTML() {
  if (!coachRefreshAttempted) {
    coachRefreshAttempted = true;
    fetchCoachTasksFromDrive().then(fresh => {
      if (fresh && (fresh.coachSummary || fresh.ruleReminder)) {
        try { render(); } catch (_) {}
      }
    }).catch(() => {});
  }
  const note = getCachedCoachNote();
  if (!note || (!note.coachSummary && !note.ruleReminder)) return '';
  if (note.forDate) {
    const diffDays = Math.abs((new Date(note.forDate).getTime() - Date.now()) / 86400000);
    if (!Number.isFinite(diffDays) || diffDays > 3) return '';
  }
  const tarih = note.forDate ? ` · ${esc(note.forDate)}` : '';
  const gorevSayi = Array.isArray(note.tasks) ? note.tasks.length : 0;
  return `
    <div class="metric" style="margin-top:1rem;border-left:3px solid var(--accent)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.35rem">
        <div class="metric-k" style="margin:0;color:var(--accent)">Günlük Koç Notu${tarih}</div>
        ${gorevSayi ? `<span class="chip accent" style="font-size:0.72rem">${gorevSayi} ödev hazır</span>` : ''}
      </div>
      ${note.coachSummary ? `<div style="font-size:0.9rem;line-height:1.45;color:var(--ink)">${esc(note.coachSummary)}</div>` : ''}
      ${note.ruleReminder ? `<div style="font-size:0.82rem;line-height:1.4;color:var(--ink-2);margin-top:0.45rem;padding-top:0.45rem;border-top:1px solid var(--line)"><b>Kural notu:</b> ${esc(note.ruleReminder)}</div>` : ''}
    </div>`;
}
