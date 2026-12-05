/* ---------------------------------------------------------------
   BEFALIA OS: CANCEL, RESTORE OR MOVE A CLASS          18 October 2026

   Asked by Befa: "click the X to delete a schedule in my calendar
   that shows in my to-do list, or reschedule it, all synchronized."

   Befalia OS knows a class by the Google Calendar event id(s) the
   morning sync wrote into its To-Do row (gcal:<id>). This action
   (WRITES_.classCalEdit) takes those ids and changes the class at its
   source, so the calendar, OS_SCHEDULE, the instructor pages, packing,
   reminders and the To-Do all agree:

     - a student course session is MANAGED from an OS_SCHEDULE row (its
       description says so, and the row holds its Event ID). It is
       changed through scApiSave_, exactly as the /academy Schedule
       screen does: status cancelled, status scheduled, or a new date,
       start and end. That save syncs the calendar itself.
     - a Bali regular class ("... · Regular class") or an all-day class
       block has no sheet row. Its event is edited directly, the same
       way scSync marks a cancelled class: title "CANCELLED · ...",
       grey, never deleted.

   op cancel   marks it cancelled (undo with restore)
   op restore  takes the cancel back
   op move     new date and times (timed class), or new first and last
               day (all-day block). Never to a day before today.

   It looks up a repeating-series day by its REST instance id
   (<series>_<original start>, e.g. 4ekh..._20261205T000000Z) and changes
   only that day. If the stored id is gone, it tries once to find the
   event by the To-Do or OS_SCHEDULE date and title, relinks when there
   is exactly one match, and says so. It refuses, before writing anything:
   an id that is not on the DiveArts Bali or Jakarta calendar and cannot
   be matched by date and title, a request that names a whole repeating
   series (not one day), an event that is not a class, a managed event
   whose OS_SCHEDULE row is gone, moving a cancelled or finished class,
   and a move that changes a timed class into an all-day one or back.
   Nobody is invited to any event, so Google emails no one. Nothing
   here sends a message to a student.

   Lives in its own file and registers itself in WRITES_ the way
   ScheduleCalendar.gs does, so Code.gs is not edited.
   --------------------------------------------------------------- */
var BC_MAX_IDS = 12;
var BC_CANCEL = 'CANCELLED · ';
var BC_CLASS_WORDS = /class|mermaid|dance|\buw\b|course/i;

function bcStr_(v) { return String(v == null ? '' : v).trim(); }
function bcBare_(id) { return bcStr_(id).replace(/@google\.com$/i, ''); }
function bcRealDate_(v) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bcStr_(v));
  if (!m) return false;
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
function bcTime_(v) {
  var m = /^(\d{1,2}):(\d{2})$/.exec(bcStr_(v));
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return (+m[1] < 10 ? '0' : '') + (+m[1]) + ':' + m[2];
}
function bcAddDays_(ymd, n) {
  var p = ymd.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}

/** A REST instance id of a repeating series: <seriesId>_<original start>, e.g. 4ekh..._20261205T000000Z
    (or _20261205 for an all-day one). Google keeps it when one day of the series is moved or edited.
    CalendarApp only knows the series iCalUID, so getEventById can never find such an id. */
function bcInstanceParts_(bare) {
  var m = /^([A-Za-z0-9]{5,100})_(\d{8})(?:T(\d{2})(\d{2})(\d{2})Z)?$/.exec(bcStr_(bare));
  if (!m) return null;
  var orig = m[3] ? new Date(Date.UTC(+m[2].slice(0, 4), +m[2].slice(4, 6) - 1, +m[2].slice(6, 8), +m[3], +m[4], +m[5]))
                  : new Date(Date.UTC(+m[2].slice(0, 4), +m[2].slice(4, 6) - 1, +m[2].slice(6, 8), 12, 0, 0));
  return { series: m[1], orig: orig, allDay: !m[3] };
}

/** One occurrence of a series, as a CalendarEvent that changes only that day.
    Exactly one match or nothing: two matches never guess. */
function bcFindInstance_(parts, bare) {
  var keys = ['Bali', 'Jakarta'];
  for (var i = 0; i < keys.length; i++) {
    var first = scFindEvent(keys[i], parts.series + '@google.com') || scFindEvent(keys[i], parts.series);
    if (!first) continue;
    var cal = CalendarApp.getCalendarById(first.getOriginalCalendarId());
    if (!cal) continue;
    // Where the instance is now. The Advanced Calendar service gives it exactly; without it,
    // look one day either side of the original start (a moved day stays near its old slot).
    var centre = parts.orig, span = 36 * 3600000;
    try {
      if (typeof Calendar !== 'undefined' && Calendar.Events && Calendar.Events.get) {
        var raw = Calendar.Events.get(first.getOriginalCalendarId(), bare);
        var st = raw && raw.start && (raw.start.dateTime || raw.start.date);
        if (st) { centre = new Date(st); span = 12 * 3600000; }
      }
    } catch (e) { /* fall back to the window */ }
    var hits = cal.getEvents(new Date(centre.getTime() - span), new Date(centre.getTime() + span)).filter(function (e) {
      return bcStr_(e.getId()).replace(/@google\.com$/i, '') === parts.series;
    });
    if (hits.length === 1) return { calKey: keys[i], ev: hits[0], instance: true };
    if (hits.length > 1) throw new Error('Two days of the repeating class ' + parts.series + ' sit close together. Nothing changed. Change it on the calendar.');
  }
  return null;
}

/** The event on either DiveArts calendar, by its id with or without @google.com,
    or by its REST instance id when it is one day of a repeating series. */
function bcFind_(bare) {
  var parts = bcInstanceParts_(bare);
  if (parts) return bcFindInstance_(parts, bare);
  var keys = ['Bali', 'Jakarta'];
  for (var i = 0; i < keys.length; i++) {
    var ev = scFindEvent(keys[i], bare + '@google.com') || scFindEvent(keys[i], bare);
    if (ev) return { calKey: keys[i], ev: ev };
  }
  return null;
}

/** The move the caller asked for, checked. Timed: date, start, end. All-day: date, endDate. */
function bcMove_(p, today) {
  var m = p.move || {};
  var date = bcStr_(m.date);
  if (!bcRealDate_(date)) throw new Error('Pick the new date.');
  if (date < today) throw new Error('The new date ' + date + ' is before today. A class can only move to today or later.');
  var start = bcStr_(m.start), end = bcStr_(m.end);
  if (start || end) {
    var s = bcTime_(start), e = bcTime_(end);
    if (!s || !e) throw new Error('Give the new start and end as times, for example 10:00 and 12:00.');
    if (e <= s) throw new Error('The end time has to be after the start time.');
    return { allDay: false, date: date, start: s, end: e };
  }
  var last = bcStr_(m.endDate) || date;
  if (!bcRealDate_(last) || last < date) throw new Error('The last day has to be on or after the first day.');
  if (bcAddDays_(date, 31) < last) throw new Error('A class block can be at most a month long.');
  return { allDay: true, date: date, endDate: last };
}


/** Title as used to match a stale id back to the live event. */
function bcNormTitle_(s) {
  return bcStr_(s)
    .replace(/^Teach:\s*/i, '')
    .replace(/^(CANCELLED|MOVED TO [A-Z]+) · /, '')
    .replace(/\s*·\s*\d{1,2}:\d{2}\s*(WITA|WIB)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** The DiveArts Bali or Jakarta calendar, by the id in SC.CAL if present, otherwise by its name. */
function bcCal_(key) {
  var meta = SC.CAL[key] || {};
  var id = meta.id || meta.calendarId;
  if (id) {
    var c = CalendarApp.getCalendarById(id);
    if (c) return c;
  }
  var name = key === 'Jakarta' ? 'DiveArts Jakarta' : 'DiveArts Bali';
  var list = CalendarApp.getCalendarsByName(name);
  return (list && list.length) ? list[0] : null;
}

function bcMissingMsg_(bare, hint) {
  var extra = (hint && (hint.title || hint.date)) ? ' I also looked for it by its date and title.' : '';
  return 'Calendar event ' + bare + ' is not on the DiveArts Bali or Jakarta calendar any more.' + extra + ' Nothing changed.';
}

/** True for a session the morning sync would copy: Befalia is the instructor, or a Regular class / all-day class block. */
function bcIsClass_(ev) {
  var title = ev.getTitle().replace(/^(CANCELLED|MOVED TO [A-Z]+) · /, '');
  var desc = bcStr_(ev.getDescription());
  if (/Instructor:\s*Befalia/i.test(desc)) return true;
  if (/·\s*regular class\s*$/i.test(title)) return true;
  if (ev.isAllDayEvent() && BC_CLASS_WORDS.test(title)) return true;
  return false;
}

/** The live REST id of a found event, so a stale To-Do marker can be rewritten.
    Falls back to CalendarApp's iCalUID when the Advanced Calendar service is off. */
function bcLiveId_(hit) {
  try {
    if (typeof Calendar !== 'undefined' && Calendar.Events && Calendar.Events.list) {
      var calId = hit.ev.getOriginalCalendarId();
      var start = hit.ev.isAllDayEvent() ? hit.ev.getAllDayStartDate() : hit.ev.getStartTime();
      var res = Calendar.Events.list(calId, {
        timeMin: new Date(start.getTime() - 60000).toISOString(),
        timeMax: new Date(start.getTime() + 60000).toISOString(),
        maxResults: 10,
        singleEvents: true
      });
      var items = (res && res.items) || [];
      var title = hit.ev.getTitle();
      var match = items.filter(function (it) { return it && it.summary === title && it.status !== 'cancelled'; });
      if (match.length === 1 && match[0].id) return match[0].id;
    }
  } catch (e) { /* iCalUID is still enough to find a non-repeating event later */ }
  return bcBare_(hit.ev.getId());
}

/** When the stored id is gone, find exactly one event by the To-Do or sheet row's date and title. */
function bcFindByHint_(hint) {
  var date = bcStr_(hint && hint.date);
  var want = bcNormTitle_(hint && (hint.title || hint.name));
  if (!bcRealDate_(date) || !want) return null;
  var all = [];
  var keys = ['Bali', 'Jakarta'];
  for (var i = 0; i < keys.length; i++) {
    var cal = bcCal_(keys[i]);
    if (!cal) continue;
    var tz = SC.CAL[keys[i]].tz;
    var from = Utilities.parseDate(date + ' 00:00', tz, 'yyyy-MM-dd HH:mm');
    var to = Utilities.parseDate(bcAddDays_(date, 1) + ' 00:00', tz, 'yyyy-MM-dd HH:mm');
    cal.getEvents(from, to).forEach(function (e) {
      var got = bcNormTitle_(e.getTitle());
      if (!got) return;
      if (got === want || got.indexOf(want) !== -1 || want.indexOf(got) !== -1) {
        all.push({ calKey: keys[i], ev: e, instance: !!e.isRecurringEvent(), relinked: true });
      }
    });
  }
  if (all.length > 1) {
    var hm = bcTime_(hint && hint.start);
    if (hm) {
      var tighter = all.filter(function (h) {
        if (h.ev.isAllDayEvent()) return false;
        return Utilities.formatDate(h.ev.getStartTime(), SC.CAL[h.calKey].tz, 'HH:mm') === hm;
      });
      if (tighter.length) all = tighter;
    }
  }
  if (all.length === 1) return all[0];
  if (all.length > 1) throw new Error('I found more than one class that could be this one on ' + date + '. Nothing changed. Fix the Google Calendar link in the To-Do notes, or change it on the calendar.');
  return null;
}

function bcStamp_() { return Utilities.formatDate(new Date(), 'Asia/Makassar', 'd MMM yyyy HH:mm') + ' WITA'; }

function bcNote_(ev, line) {
  try { ev.setDescription(bcStr_(ev.getDescription()) + (bcStr_(ev.getDescription()) ? '\n' : '') + line); } catch (e) { /* the change itself is what matters */ }
}

/** One event as it is now, for the answer. */
function bcState_(bare) {
  var h = bcFind_(bare);
  if (!h) return { id: bare, missing: true };
  var ev = h.ev, tz = SC.CAL[h.calKey].tz, all = ev.isAllDayEvent();
  var stz = Session.getScriptTimeZone();
  return {
    id: bare, cal: h.calKey, title: ev.getTitle(), allDay: all,
    cancelled: ev.getTitle().indexOf('CANCELLED') === 0,
    start: all ? Utilities.formatDate(ev.getAllDayStartDate(), stz, 'yyyy-MM-dd') : Utilities.formatDate(ev.getStartTime(), tz, "yyyy-MM-dd'T'HH:mm:ssXXX"),
    end: all ? Utilities.formatDate(ev.getAllDayEndDate(), stz, 'yyyy-MM-dd') : Utilities.formatDate(ev.getEndTime(), tz, "yyyy-MM-dd'T'HH:mm:ssXXX")
  };
}

function bcClassEdit_(p, actor) {
  var op = bcStr_(p && p.op);
  if (['cancel', 'restore', 'move'].indexOf(op) === -1) throw new Error('Unknown change "' + op.slice(0, 20) + '".');
  var raw = Array.isArray(p.ids) ? p.ids : [];
  var ids = [], seenId = {};
  raw.forEach(function (x) { var b = bcBare_(x); if (b && !seenId[b]) { seenId[b] = true; ids.push(b); } });
  if (!ids.length) throw new Error('Which class? No calendar event id came with the request.');
  if (ids.length > BC_MAX_IDS) throw new Error('At most ' + BC_MAX_IDS + ' calendar events in one change.');
  ids.forEach(function (b) { if (!/^[A-Za-z0-9_]{5,200}$/.test(b)) throw new Error('"' + b.slice(0, 40) + '" is not a calendar event id.'); });

  var today = Utilities.formatDate(new Date(), 'Asia/Makassar', 'yyyy-MM-dd');
  var mv = op === 'move' ? bcMove_(p, today) : null;

  // 1. Find every event and its sheet row. Nothing is written until all of them pass.
  var ss = scSs(), tz = ss.getSpreadsheetTimeZone(), S = scReadSchedule(ss, false);
  var byEv = {};
  for (var r = S.hr + 1; r < S.values.length; r++) {
    var o = scRowObj(S, r, tz);
    if (scIsBlankRow(o)) continue;
    var e = bcBare_(o.eventId);
    if (e) (byEv[e] = byEv[e] || []).push(o);
  }
  var managed = [], direct = [];
  ids.forEach(function (bare) {
    var rows = byEv[bare] || [];
    if (rows.length > 1) throw new Error('Two OS_SCHEDULE rows point at the same calendar event (' + rows.map(function (x) { return bcStr_(x.osId); }).join(', ') + '). Nothing changed. Fix the sheet first.');
    var hit = bcFind_(bare);
    var relinked = false;
    if (!hit && rows.length) {
      hit = bcFindByHint_({ title: bcStr_(rows[0].student) + ' ' + bcStr_(rows[0].session), date: bcStr_(rows[0].date), start: bcStr_(rows[0].start) });
      if (hit) relinked = true;
    }
    if (!hit && !rows.length && ids.length === 1) {
      hit = bcFindByHint_(p && p.hint);
      if (hit) relinked = true;
    }
    if (rows.length) {
      var row = rows[0], st = scNorm(row.status);
      if (op === 'move') {
        if (/cancel|done|no_show|resched/.test(st)) throw new Error(bcStr_(row.student) + ' ' + bcStr_(row.session) + ' is ' + st + '. Only a class still to come can be moved. Nothing changed.');
        if (!scCityKey(row.city)) throw new Error(bcStr_(row.student) + ' ' + bcStr_(row.session) + ' has no City on OS_SCHEDULE. Nothing changed.');
        if (mv.allDay) throw new Error('A student session needs a start and end time. Nothing changed.');
      }
      if (op === 'cancel' && /done|no_show/.test(st)) throw new Error(bcStr_(row.student) + ' ' + bcStr_(row.session) + ' is already ' + st + '. Nothing changed.');
      managed.push({ id: bare, row: row, hit: hit, relinked: relinked });
      return;
    }
    if (!hit) throw new Error(bcMissingMsg_(bare, p && p.hint));
    var ev = hit.ev, desc = bcStr_(ev.getDescription());
    if (/Managed from OS_SCHEDULE row/i.test(desc)) throw new Error('"' + ev.getTitle() + '" belongs to an OS_SCHEDULE row that no longer holds its Event ID. Nothing changed. Fix it on the /academy Schedule screen.');
    var title = ev.getTitle().replace(/^(CANCELLED|MOVED TO [A-Z]+) · /, '');
    var parts = bcInstanceParts_(bare);
    if (hit.instance || ev.isRecurringEvent()) {
      // One named day is allowed (only that day changes). A request that names the
      // whole series is still refused, so the rest of the Saturdays stay put.
      if (!hit.instance) throw new Error('"' + ev.getTitle() + '" is part of a repeating series, which this does not change. Nothing changed.');
      if (parts && byEv[parts.series]) throw new Error('"' + ev.getTitle() + '" belongs to an OS_SCHEDULE row. Nothing changed. Fix it on the /academy Schedule screen.');
    }
    if (!bcIsClass_(ev)) throw new Error('"' + ev.getTitle() + '" does not look like a class. Nothing changed.');
    if (op === 'move') {
      if (ev.getTitle().indexOf('CANCELLED') === 0) throw new Error('"' + title + '" is cancelled. Restore it first, then move it. Nothing changed.');
      if (ev.isAllDayEvent() !== mv.allDay) throw new Error(mv.allDay ? '"' + title + '" has times. Give a start and end time.' : '"' + title + '" is an all-day block. Give the first and last day, no times.');
    }
    direct.push({ id: bare, hit: hit, title: title, relinked: relinked });
  });

  // 2. Classes with an OS_SCHEDULE row: one save, the same path as /academy Schedule.
  var save = null, changes = [];
  managed.forEach(function (m) {
    var st = scNorm(m.row.status), set = null;
    if (op === 'cancel' && !/cancel/.test(st)) set = { status: 'cancelled' };
    if (op === 'restore' && /cancel/.test(st)) set = { status: 'scheduled' };
    if (op === 'move') set = { date: mv.date, start: mv.start, end: mv.end };
    if (set) changes.push({ osId: bcStr_(m.row.osId), invoice: bcStr_(m.row.invoice), student: bcStr_(m.row.student), set: set });
  });
  if (changes.length) save = scApiSave_({ changes: changes, adds: [] }, actor);
  // scSync renames a cancelled event but keeps its "Status:" line; packing reads that line.
  if (op === 'cancel') managed.forEach(function (m) {
    var h = bcFind_(m.id);
    if (!h) return;
    var d0 = bcStr_(h.ev.getDescription());
    if (/^Status:.*$/m.test(d0) && !/^Status:\s*cancel/im.test(d0)) { try { h.ev.setDescription(d0.replace(/^Status:.*$/m, 'Status: cancelled')); } catch (e) {} }
  });

  // 3. Regular classes and all-day blocks: the event itself.
  var stamp = bcStamp_(), errors = [];
  direct.forEach(function (d) {
    var ev = d.hit.ev;
    try {
      if (op === 'cancel') {
        if (ev.getTitle().indexOf('CANCELLED') !== 0) {
          ev.setTitle(BC_CANCEL + ev.getTitle());
          ev.setColor(CalendarApp.EventColor.GRAY);
          bcNote_(ev, 'Cancelled by Befa in Befalia OS on ' + stamp + '.');
        }
      } else if (op === 'restore') {
        if (ev.getTitle().indexOf(BC_CANCEL) === 0) {
          ev.setTitle(ev.getTitle().slice(BC_CANCEL.length));
          try { ev.setColor(''); } catch (colourErr) { /* title is what counts */ }
          bcNote_(ev, 'Restored by Befa in Befalia OS on ' + stamp + '.');
        }
      } else if (mv.allDay) {
        var stz = Session.getScriptTimeZone();
        var was = bcState_(d.id);
        var first = Utilities.parseDate(mv.date + ' 12:00', stz, 'yyyy-MM-dd HH:mm');
        if (mv.endDate === mv.date) ev.setAllDayDate(first);
        else ev.setAllDayDates(first, Utilities.parseDate(bcAddDays_(mv.endDate, 1) + ' 12:00', stz, 'yyyy-MM-dd HH:mm'));
        bcNote_(ev, 'Moved by Befa in Befalia OS on ' + stamp + ', was ' + was.start + ' to ' + bcAddDays_(was.end, -1) + '.');
      } else {
        var ctz = SC.CAL[d.hit.calKey].tz;
        var was2 = bcState_(d.id);
        ev.setTime(Utilities.parseDate(mv.date + ' ' + mv.start, ctz, 'yyyy-MM-dd HH:mm'),
                   Utilities.parseDate(mv.date + ' ' + mv.end, ctz, 'yyyy-MM-dd HH:mm'));
        bcNote_(ev, 'Moved by Befa in Befalia OS on ' + stamp + ', was ' + was2.start + ' to ' + was2.end + '.');
      }
    } catch (err) { errors.push(d.title + ': ' + (err && err.message || err)); }
  });

  var cal = save && save.calendar;
  var relinks = [];
  function remember(item) {
    if (!item || !item.relinked || !item.hit) return;
    var live = bcLiveId_(item.hit);
    if (live && live !== item.id) relinks.push({ from: item.id, to: live });
  }
  managed.forEach(remember);
  direct.forEach(remember);
  var warning = relinks.length ? 'The calendar link was out of date. I found the class from its date and title and updated the link. Nothing else was guessed.' : '';
  return {
    ok: errors.length === 0, op: op, by: bcStr_(actor),
    error: errors.length ? 'Not every calendar event changed: ' + errors.join('; ') : undefined,
    managed: managed.length, changed: changes.length, direct: direct.length,
    calendar: cal || null, syncError: (save && save.syncError) || '',
    deferred: (cal && cal.deferred) || 0,
    relinked: relinks, warning: warning,
    events: ids.map(function (id) {
      var link = relinks.filter(function (r) { return r.from === id; })[0];
      var st = bcState_(link ? link.to : id);
      if (link) { st.asked = id; st.relinked = true; st.id = link.to; }
      return st;
    })
  };
}

function bcRegisterApi_() {
  if (typeof WRITES_ !== 'object' || !WRITES_) return false;
  WRITES_.classCalEdit = function (p, actor) {
    var out = bcClassEdit_(p, actor);
    return { id: out.events.map(function (e) { return e.id; }).join(' '),
             detail: out.op + ' ' + out.managed + ' sheet, ' + out.direct + ' calendar' + (out.ok ? '' : ' (' + out.error + ')'), body: out };
  };
  return true;
}
var BC_API_REGISTERED = bcRegisterApi_();

/* Node test hook. */
if (typeof module !== 'undefined') {
  module.exports = { bcClassEdit_: bcClassEdit_, bcMove_: bcMove_, bcBare_: bcBare_ };
}
