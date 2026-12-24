// Marker_Retime.jsx  -  dockable ScriptUI panel for After Effects
// ------------------------------------------------------------------
//   * Markers INSIDE a precomp define named segments (clips).
//     Segment = marker time -> marker time + duration (if the marker has a duration)
//               otherwise -> next marker, or end of the precomp.
//   * Layer markers on the precomp LAYER (comment = segment name) tell the layer
//     which segment to play from that moment. Comment ending with " [R]" = play reversed.
//   * Layer marker DURATION = how long the segment takes. Duration 0 = normal speed.
//
// Modes:  LIVE = expression on Time Remap.   BAKE = real keyframes (fastest).
//
// Independent by design:
//   * Only layers on which "Enable / Update Retiming" was pressed are read or changed.
//   * No background timer and no scheduled tasks, so nothing is shared with other scripts.
//     Marker edits are picked up when the pointer enters this panel or a button is used.
//
// Install once: copy to .../Adobe After Effects <ver>/Support Files/Scripts/ScriptUI Panels/
// Updates are stored in the user data folder, so they need no admin rights.
//
// RELEASING: raise VERSION below, keep the last line of this file, upload this
//            one file to UPDATE_URL. ASCII characters only.
// ------------------------------------------------------------------

(function MarkerRetime(thisObj) {

    var VERSION = "3.1.0";
    var UPDATE_URL = "https://raw.githubusercontent.com/horynhoang/marker-retime/main/Marker_Retime.jsx";

    var TAG = "MarkerRetime";
    var REV = " [R]";
    var SECTION = "MarkerRetime";
    var END_MARK = "// END_OF_MARKER_RETIME";
    var G = $.global;
    var NOT_ENABLED = "This layer does not use Marker Retime yet.\nSelect it and press \"Enable / Update\" first.";

    // ---------------- updater ----------------

    function cacheFile() { return new File(Folder.userData.fsName + "/MarkerRetime/Marker_Retime.jsx"); }

    // Diagnostic log, on this computer only: <user data>/MarkerRetime/log.txt
    function log(text) {
        try {
            var f = new File(Folder.userData.fsName + "/MarkerRetime/log.txt");
            if (!f.parent.exists) f.parent.create();
            f.encoding = "UTF-8";
            if (!f.open(f.exists && f.length < 200000 ? "a" : "w")) return;
            f.writeln((new Date()).toString().substr(4, 20) + " | " + text);
            f.close();
        } catch (e) {}
    }
    function errText(e) { return e.toString() + (e.line ? " (line " + e.line + ")" : ""); }

    function readText(f) {
        f.encoding = "UTF-8";
        if (!f.open("r")) return "";
        var s = f.read();
        f.close();
        return s;
    }

    // "" unless the text is a complete copy of this script
    function versionOf(text) {
        if (text.indexOf("(function MarkerRetime(") < 0) return "";
        if (text.replace(/\s+$/, "").slice(-END_MARK.length) !== END_MARK) return "";
        var m = /var VERSION = "(\d+\.\d+\.\d+)"/.exec(text);
        return m ? m[1] : "";
    }

    function isNewer(a, b) {
        if (!a) return false;
        var x = a.split("."), y = b.split(".");
        for (var i = 0; i < 3; i++) {
            var d = parseInt(x[i], 10) - parseInt(y[i], 10);
            if (d !== 0) return d > 0;
        }
        return false;
    }

    function clearPanel(p) {
        while (p.children.length > 0) p.remove(p.children[0]);
    }

    // Run the downloaded copy if it is newer than this file.
    function runCached(host) {
        var f = cacheFile();
        if (!f.exists || !isNewer(versionOf(readText(f)), VERSION)) return false;
        G.MarkerRetimeHost = { host: host };
        try { $.evalFile(f); return true; }
        catch (e) {
            try { f.remove(); } catch (e1) {}
            if (host instanceof Panel) clearPanel(host);
            say("Marker Retime: the downloaded update failed and was removed.\n" + e.toString());
            return false;
        }
        finally { G.MarkerRetimeHost = null; }
    }

    function updateUrl() { return UPDATE_URL ? UPDATE_URL : getSetting("updateUrl", ""); }

    // The URL goes into a command line, so only plain https addresses are accepted.
    function urlOk(u) { return /^https:\/\/[A-Za-z0-9.\-]+(:\d+)?\/[A-Za-z0-9._~\/\-]+$/.test(u); }

    function quietRemove(f) { try { if (f.exists) f.remove(); } catch (e) {} }

    // Returns { status: "updated" | "current" | "error", msg }
    function checkUpdate() {
        var url = updateUrl();
        if (!urlOk(url)) return { status: "error", msg: "Update address must be https and a plain path." };
        var target = cacheFile();
        var tmp = new File(target.fsName + ".tmp");
        if (!target.parent.exists && !target.parent.create()) {
            return { status: "error", msg: "Turn on: Preferences > Scripting & Expressions > Allow Scripts to Write Files and Access Network." };
        }
        quietRemove(tmp);
        var isWin = $.os.indexOf("Windows") >= 0;
        var cmd = (isWin ? "curl.exe" : "/usr/bin/curl") +
            " -fsSL --proto =https --proto-redir =https --connect-timeout 4 --max-time 10 " +
            "\"" + url + "?t=" + (new Date()).getTime() + "\"";
        var text = "";
        try {
            system.callSystem(cmd + " -o \"" + tmp.fsName + "\"");
            if (tmp.exists) text = readText(tmp);
            else if (/[^\x20-\x7E]/.test(tmp.fsName)) text = system.callSystem(cmd); // path curl may not open
        } catch (e) {
            return { status: "error", msg: e.toString() };
        }
        quietRemove(tmp);
        text = text.replace(/\r\n?/g, "\n");
        var v = versionOf(text);
        if (!v) return { status: "error", msg: "No valid Marker_Retime.jsx at the update address." };
        if (!isNewer(v, VERSION)) return { status: "current", msg: "v" + VERSION + " is the latest." };
        target.encoding = "UTF-8";
        target.lineFeed = "Unix";
        if (!target.open("w")) return { status: "error", msg: "Cannot write " + target.fsName };
        target.write(text);
        target.close();
        if (versionOf(readText(target)) !== v) {
            quietRemove(target);
            return { status: "error", msg: "The update was not saved completely." };
        }
        return { status: "updated", msg: "Updated to v" + v };
    }

    function say(text) { alert(text); }
    function ask(text, def) { return prompt(text, def); }

    // ---------------- helpers ----------------

    function getSetting(key, def) {
        try {
            if (app.settings.haveSetting(SECTION, key)) return app.settings.getSetting(SECTION, key);
        } catch (e) {}
        return def;
    }
    function saveSetting(key, val) {
        try { app.settings.saveSetting(SECTION, key, String(val)); } catch (e) {}
    }

    function activeComp() {
        var c = app.project.activeItem;
        return (c instanceof CompItem) ? c : null;
    }

    function selectedPrecomps(comp) {
        var out = [];
        if (!comp) return out;
        var sel = comp.selectedLayers;
        for (var i = 0; i < sel.length; i++) {
            if (sel[i] instanceof AVLayer && sel[i].source instanceof CompItem) out.push(sel[i]);
        }
        return out;
    }

    function endsWith(str, suffix) {
        return str.length >= suffix.length && str.substr(str.length - suffix.length) === suffix;
    }

    function parseComment(c) {
        if (endsWith(c, REV)) return { name: c.substr(0, c.length - REV.length), rev: true };
        return { name: c, rev: false };
    }

    // Read all source markers ONCE and build a name -> segment map.
    function getSegments(src) {
        var mk = src.markerProperty;
        var n = mk.numKeys, list = [], map = {};
        for (var i = 1; i <= n; i++) {
            var mv = mk.keyValue(i);
            var t = mk.keyTime(i);
            var end = src.duration;
            if (mv.duration > 0) end = t + mv.duration;
            else if (i < n) end = mk.keyTime(i + 1);
            var name = mv.comment ? mv.comment : ("M" + i);
            var seg = { name: name, start: t, end: end, auto: !mv.comment };
            list.push(seg);
            if (!map.hasOwnProperty(name)) map[name] = seg;
        }
        return { list: list, map: map };
    }

    function segAt(list, t) {
        for (var i = 0; i < list.length; i++) if (Math.abs(list[i].start - t) < 1e-3) return list[i];
        return null;
    }

    // Mode tag stored in the layer's comment field
    function setModeTag(layer, mode) {
        var c = layer.comment.replace(new RegExp(TAG + ":(live|bake)", "g"), "");
        c = c.replace(/^\s+|\s+$/g, "");
        if (mode) c = (c ? c + " " : "") + TAG + ":" + mode;
        layer.comment = c;
    }
    // Segment starts this layer already knows about, saved in the layer comment so that
    // they survive closing the project. Tells a NEW precomp marker from one the user deleted.
    function knownText(list) {
        var t = [];
        for (var i = 0; i < list.length; i++) t.push(String(Math.round(list[i].start * 1000)));
        return t.join(",");
    }
    function getKnown(layer) {
        var m = /MarkerRetime:known=([\d,\-]*);/.exec(layer.comment);
        return m ? m[1] : null;
    }
    function setKnown(layer, text) {
        var c = layer.comment.replace(/\s*MarkerRetime:known=[\d,\-]*;/g, "");
        if (text !== null) c = (c ? c + " " : "") + TAG + ":known=" + text + ";";
        layer.comment = c;
    }
    function isBaked(layer) {
        return layer.comment.indexOf(TAG + ":bake") >= 0;
    }
    function isLive(layer) { return layer.comment.indexOf(TAG + ":live") >= 0; }
    // The one rule for touching a layer: it was enabled with this panel, and no other
    // tool has taken over its Time Remap since.
    function isRetimed(layer) {
        if (!(layer instanceof AVLayer) || !(layer.source instanceof CompItem)) return false;
        if (layer.comment.indexOf(TAG + ":") < 0) return false;
        if (isBaked(layer)) return true;
        if (!isLive(layer) || !layer.timeRemapEnabled) return false;
        return layer.property("ADBE Time Remapping").expression.indexOf("// " + TAG) === 0;
    }

    function retimedLayers(comp, sourceId) {
        var out = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i);
            if (isRetimed(L) && (sourceId === undefined || L.source.id === sourceId)) out.push(L);
        }
        return out;
    }

    function layersUsing(src) {
        var out = [], comps = src.usedIn;
        for (var i = 0; i < comps.length; i++) out = out.concat(retimedLayers(comps[i], src.id));
        return out;
    }

    function unlocked(layer, fn) {
        var was = layer.locked;
        if (was) layer.locked = false;
        try { fn(); } finally { if (was) layer.locked = true; }
    }

    // ---------------- live expression ----------------

    var EXPR = [
        "// " + TAG + " (live)",
        "var R = \"" + REV + "\", m = marker, res = value;",
        "if (m.numKeys > 0) {",
        "  var i = m.nearestKey(time).index;",
        "  if (m.key(i).time > time) i--;",
        "  if (i > 0) {",
        "    var k = m.key(i), c = k.comment, rev = false;",
        "    if (c.length > R.length && c.slice(-R.length) == R) { rev = true; c = c.slice(0, -R.length); }",
        "    var sm = source.marker, sn = sm.numKeys, s = -1, e = 0;",
        "    for (var j = 1; j <= sn; j++) {",
        "      var sk = sm.key(j), nm = sk.comment || (\"M\" + j);",
        "      if (nm == c) { s = sk.time; e = sk.duration > 0 ? s + sk.duration : (j < sn ? sm.key(j + 1).time : source.duration); break; }",
        "    }",
        "    if (s >= 0) {",
        "      var len = Math.max(e - s - source.frameDuration, 0);",
        "      var el = Math.max(time - k.time, 0), D = k.duration;",
        "      if (D > 0) {",
        "        var span = Math.max(D - thisComp.frameDuration, 0);",
        "        el = span > 0 ? Math.min(el, span) * len / span : 0;",
        "      } else { el = Math.min(el, len); }",
        "      res = rev ? (s + len) - el : s + el;",
        "    }",
        "  }",
        "}",
        "res;"
    ].join("\n");

    function applyLive(layer, force) {
        if (!layer.timeRemapEnabled) layer.timeRemapEnabled = true;
        var tr = layer.property("ADBE Time Remapping");
        if (tr.expression !== EXPR) tr.expression = EXPR;
        else if (force) tr.expressionEnabled = false; // forces After Effects to evaluate again
        if (!tr.expressionEnabled) tr.expressionEnabled = true;
        if (!isLive(layer)) setModeTag(layer, "live");
    }

    // ---------------- bake to keyframes ----------------

    function computeKeys(layer) {
        var src = layer.source, comp = layer.containingComp;
        var fd = src.frameDuration, cfd = comp.frameDuration;
        var segs = getSegments(src).map;
        var lm = layer.property("ADBE Marker");
        var n = lm.numKeys;
        var times = [], vals = [], linearOut = [];
        var endLimit = Math.max(layer.outPoint, comp.duration);
        var lastT = -1e9;

        for (var i = 1; i <= n; i++) {
            var t = lm.keyTime(i);
            if (t <= lastT + 1e-6) continue; // ignore stacked markers
            var mv = lm.keyValue(i);
            var p = parseComment(mv.comment);
            if (!segs.hasOwnProperty(p.name)) continue;
            var s = segs[p.name];

            // len  = source time to play; span = time it takes on the layer
            var len = Math.max(s.end - s.start - fd, 0);
            var span = len, speed = 1;
            if (mv.duration > 0) {
                span = Math.max(mv.duration - cfd, 0);
                speed = span > 0 ? len / span : 0;
            }
            var next = (i < n) ? lm.keyTime(i + 1) : endLimit;
            var play = Math.min(span, Math.max(next - cfd - t, 0)); // cut if next marker comes first
            var a = p.rev ? s.start + len : s.start;
            var b = p.rev ? a - play * speed : a + play * speed;

            times.push(t); vals.push(a);
            if (play >= cfd * 0.5) {
                linearOut.push(true);
                times.push(t + play); vals.push(b);
            }
            linearOut.push(false);
            lastT = t + play;
        }
        if (!times.length) { times.push(layer.startTime); vals.push(0); linearOut.push(false); }
        return { times: times, vals: vals, linearOut: linearOut };
    }

    function keysMatch(layer, k) {
        if (!layer.timeRemapEnabled) return false;
        var tr = layer.property("ADBE Time Remapping");
        if (tr.expression !== "" || tr.numKeys !== k.times.length) return false;
        for (var i = 0; i < k.times.length; i++) {
            if (Math.abs(tr.keyTime(i + 1) - k.times[i]) > 1e-3) return false;
            if (Math.abs(tr.keyValue(i + 1) - k.vals[i]) > 1e-3) return false;
        }
        return true;
    }

    function bake(layer, k) {
        if (!k) k = computeKeys(layer);
        if (!layer.timeRemapEnabled) layer.timeRemapEnabled = true;
        var tr = layer.property("ADBE Time Remapping");
        if (tr.expression !== "") tr.expression = "";

        // Write the new keys first and only then delete old ones: Time Remap
        // must never be left without keyframes.
        tr.setValuesAtTimes(k.times, k.vals);
        var keep = {}, i;
        for (i = 0; i < k.times.length; i++) keep[tr.nearestKeyIndex(k.times[i])] = true;
        for (i = tr.numKeys; i >= 1; i--) if (!keep[i]) tr.removeKey(i);

        var L = KeyframeInterpolationType.LINEAR, H = KeyframeInterpolationType.HOLD;
        for (i = 1; i <= tr.numKeys; i++) {
            tr.setInterpolationTypeAtKey(i, L, k.linearOut[i - 1] ? L : H);
        }
        if (!isBaked(layer)) setModeTag(layer, "bake");
    }

    function removeRetiming(layer) {
        if (layer.timeRemapEnabled) {
            layer.property("ADBE Time Remapping").expression = "";
            layer.timeRemapEnabled = false;
        }
        setKnown(layer, null);
        setModeTag(layer, null);
    }

    // ---------------- sync: precomp markers -> layer markers ----------------
    // Each layer marker remembers its segment in its marker parameters:
    //   mr_s = segment start, mr_n = segment length (both in precomp seconds)
    //   mr_f = "1" when made by Extract All: it follows the precomp's timing.

    function remember(mv, seg, follow) {
        var p = mv.getParameters();
        p.mr_s = String(seg.start);
        p.mr_n = String(seg.end - seg.start);
        if (follow) p.mr_f = "1";
        mv.setParameters(p);
    }

    // Work out what must change, without touching the project.
    // opt.old   = segment list before the edit (when known)
    // opt.added = new precomp segments, opt.fill = add every missing segment
    // opt.reset = put every marker back to 100% speed
    function listMap(list) {
        var m = {};
        for (var i = 0; i < list.length; i++) if (!m.hasOwnProperty(list[i].name)) m[list[i].name] = list[i];
        return m;
    }

    // Does this layer play the precomp's segments at their original timing?
    function followsTiming(layer, base, tol) {
        var lm = layer.property("ADBE Marker"), k = layer.stretch / 100;
        var map = listMap(base), found = 0, placed = 0;
        for (var i = 1; i <= lm.numKeys; i++) {
            var mv = lm.keyValue(i), q = mv.getParameters(), start = null;
            if (q.mr_f === "1") return true;
            var name = parseComment(mv.comment).name;
            if (q.mr_s !== undefined) start = parseFloat(q.mr_s);
            else if (map.hasOwnProperty(name)) start = map[name].start;
            if (start === null) continue;
            found++;
            if (Math.abs(lm.keyTime(i) - (layer.startTime + start * k)) < tol) placed++;
        }
        if (placed === 0) return false;
        return (placed >= base.length) || (placed >= 2 && placed === found);
    }

    function isKnown(text, start) {
        var a = text.split(","), ms = Math.round(start * 1000);
        for (var i = 0; i < a.length; i++) if (a[i] !== "" && Math.abs(parseInt(a[i], 10) - ms) <= 1) return true;
        return false;
    }

    // Every marker that belongs to a segment still sits at its original time
    function allInPlace(layer, list, tol) {
        var lm = layer.property("ADBE Marker"), map = listMap(list), k = layer.stretch / 100, n = 0;
        for (var i = 1; i <= lm.numKeys; i++) {
            var mv = lm.keyValue(i), q = mv.getParameters(), start = null;
            var name = parseComment(mv.comment).name;
            if (q.mr_s !== undefined) start = parseFloat(q.mr_s);
            else if (map.hasOwnProperty(name)) start = map[name].start;
            if (start === null) continue;
            if (Math.abs(lm.keyTime(i) - (layer.startTime + start * k)) >= tol) return false;
            n++;
        }
        return n > 0;
    }

    // True if t is a segment boundary of the precomp
    function isBoundary(S, src, t) {
        if (Math.abs(src.duration - t) < 1e-3) return true;
        for (var i = 0; i < S.list.length; i++) {
            if (Math.abs(S.list[i].start - t) < 1e-3 || Math.abs(S.list[i].end - t) < 1e-3) return true;
        }
        return false;
    }

    function planMarkers(layer, opt) {
        var S = getSegments(layer.source);
        var lm = layer.property("ADBE Marker");
        var k = layer.stretch / 100;
        var tol = layer.containingComp.frameDuration / 2;
        var plan = { edit: [], remove: [], add: [] }, used = {};
        var oldMap = opt.old ? listMap(opt.old) : {};
        var follows = followsTiming(layer, opt.old ? opt.old : S.list, tol);
        var mine = !!opt.enable || isRetimed(layer), withParams = 0;

        for (var i = 1; i <= lm.numKeys; i++) {
            var mv = lm.keyValue(i), t = lm.keyTime(i);
            var p = parseComment(mv.comment), q = mv.getParameters();
            var stored = q.mr_s !== undefined, known = stored;
            if (stored) withParams++;
            var oldS = parseFloat(q.mr_s), oldN = parseFloat(q.mr_n);
            if (!stored && oldMap.hasOwnProperty(p.name)) { // made by an older version
                known = true;
                oldS = oldMap[p.name].start;
                oldN = oldMap[p.name].end - oldS;
            }
            var seg = S.map.hasOwnProperty(p.name) ? S.map[p.name] : null;
            var there = known ? segAt(S.list, oldS) : null;
            // Renamed in the precomp, or an unnamed "M3" whose number shifted
            if (there && (!seg || (seg.auto && there.auto))) seg = there;

            var inPlace = known && follows && (Math.abs(t - (layer.startTime + oldS * k)) < tol);
            if (!seg) {
                if (inPlace) plan.remove.push(i); // extracted marker whose source was deleted
                continue;
            }
            used[seg.name] = true;

            var natural = seg.end - seg.start;
            var atHome = inPlace || (follows && Math.abs(t - (layer.startTime + seg.start * k)) < tol);
            var changed = !stored || (atHome && q.mr_f !== "1") || Math.abs(oldS - seg.start) > 1e-4 || Math.abs(oldN - natural) > 1e-4;
            var comment = p.rev ? seg.name + REV : seg.name;
            if (comment !== mv.comment) { mv.comment = comment; changed = true; }
            var wasNatural = known && mv.duration > 0 && Math.abs(mv.duration - oldN * k) < tol;
            // Older layer, unknown history: a length that ends on a precomp marker was the full segment.
            if (opt.fill && atHome && q.mr_f !== "1" && mv.duration > 0 && isBoundary(S, layer.source, seg.start + mv.duration / k)) {
                wasNatural = true;
            }
            if (stored && (Math.abs(oldS - seg.start) > 1e-4 || Math.abs(oldN - natural) > 1e-4)) plan.stale = true;
            if ((opt.reset || wasNatural) && Math.abs(mv.duration - natural * k) > 1e-4) {
                mv.duration = natural * k;
                changed = true;
            }
            if (!changed) continue;
            remember(mv, seg, atHome);
            var newT = inPlace ? layer.startTime + seg.start * k : t;
            if (Math.abs(newT - t) > 1e-4) {
                plan.remove.push(i);
                plan.add.push({ t: newT, mv: mv });
            } else {
                plan.edit.push({ i: i, mv: mv });
            }
        }

        // Which precomp segments are new to this layer? New ones are always added at the
        // same time as in the precomp, also on layers arranged by hand.
        var known0 = getKnown(layer), added = opt.added ? opt.added : [];
        if (opt.fill && (follows || known0 !== null)) added = S.list;
        else if (!opt.added && known0 !== null) added = S.list;
        else if (!opt.added && opt.first && allInPlace(layer, S.list, tol)) added = S.list; // saved by an older version
        plan.blocked = [];
        for (var a = 0; a < added.length && mine; a++) {
            if (used[added[a].name]) continue;
            if (!(opt.fill && follows) && known0 !== null && isKnown(known0, added[a].start)) continue;
            var item = extracted(layer, added[a]);
            if (occupied(lm, item.t, tol, plan.remove)) plan.blocked.push(added[a].name); // never overwrite a marker
            else { plan.add.push(item); plan.fresh = added[a].name; }
        }
        plan.withParams = withParams;
        plan.follows = follows;
        plan.missing = [];
        for (var u = 0; u < S.list.length; u++) if (!used[S.list[u].name]) plan.missing.push(S.list[u].name);
        plan.known = null;
        if (mine && (opt.first || opt.fill || opt.old || known0 !== null) && known0 !== knownText(S.list)) {
            plan.known = knownText(S.list);
        }
        plan.empty = plan.known === null && !plan.edit.length && !plan.remove.length && !plan.add.length;
        return plan;
    }

    function occupied(lm, t, tol, removed) {
        for (var i = 1; i <= lm.numKeys; i++) {
            if (Math.abs(lm.keyTime(i) - t) >= tol) continue;
            var gone = false;
            for (var j = 0; j < removed.length; j++) if (removed[j] === i) gone = true;
            if (!gone) return true;
        }
        return false;
    }

    function extracted(layer, seg) {
        var k = layer.stretch / 100;
        var mv = new MarkerValue(seg.name);
        mv.duration = (seg.end - seg.start) * k;
        remember(mv, seg, true);
        return { t: layer.startTime + seg.start * k, mv: mv };
    }

    function applyMarkers(layer, plan) {
        var lm = layer.property("ADBE Marker"), i;
        for (i = 0; i < plan.edit.length; i++) lm.setValueAtKey(plan.edit[i].i, plan.edit[i].mv);
        for (i = plan.remove.length - 1; i >= 0; i--) lm.removeKey(plan.remove[i]);
        for (i = 0; i < plan.add.length; i++) lm.setValueAtTime(plan.add[i].t, plan.add[i].mv);
        if (plan.known !== null) setKnown(layer, plan.known);
    }

    // touch() is called before the first write only, so nothing-to-do leaves no undo step.
    function syncLayer(layer, opt, touch) {
        var plan = planMarkers(layer, opt);
        unlockedIfNeeded(layer, plan, touch);
        if (plan.add.length || plan.blocked.length) {
            log("  \"" + layer.name + "\": added/moved " + plan.add.length + ", blocked=[" + plan.blocked.join(",") + "]");
        }
        if (plan.blocked.length) notice = "\"" + plan.blocked[0] + "\" not added: \"" + layer.name + "\" already has a marker at that time";
        if (isBaked(layer)) {
            var k = computeKeys(layer);
            if (opt.force || !keysMatch(layer, k)) { touch(); unlocked(layer, function () { bake(layer, k); }); }
        } else if (isLive(layer)) {
            var tr = layer.timeRemapEnabled ? layer.property("ADBE Time Remapping") : null;
            if (opt.force || !tr || !tr.expressionEnabled) {
                touch(); unlocked(layer, function () { applyLive(layer, true); });
            }
        }
    }
    function unlockedIfNeeded(layer, plan, touch) {
        if (plan.empty) return;
        touch();
        unlocked(layer, function () { applyMarkers(layer, plan); });
    }
    function noTouch() {}

    // ---------------- auto-sync ----------------

    var projectPath = null, notice = "";
    var report = "";   // shown in the panel's status line
    var seenSource = {}, seenLayer = {}, beforeSync = {}, prevComp = null, prevId = null;

    function num(x) { return String(Math.round(x * 10000)); }

    function sourceSig(list) {
        var s = [];
        for (var i = 0; i < list.length; i++) s.push(list[i].name, num(list[i].start), num(list[i].end));
        return s.join("|");
    }
    function layerSig(layer) {
        var lm = layer.property("ADBE Marker");
        var s = [sourceSig(getSegments(layer.source).list), num(layer.startTime), layer.stretch, num(layer.outPoint)];
        for (var i = 1; i <= lm.numKeys; i++) {
            var mv = lm.keyValue(i);
            s.push(num(lm.keyTime(i)), mv.comment, num(mv.duration));
        }
        return s.join("|");
    }
    function layerKey(layer) {
        return layer.id !== undefined ? "L" + layer.id : layer.containingComp.id + ":" + layer.index;
    }

    function newSegments(old, list) {
        var names = {}, out = [], i;
        for (i = 0; i < old.length; i++) names[old[i].name] = true;
        for (i = 0; i < list.length; i++) {
            if (segAt(old, list[i].start)) continue;
            if (list[i].auto ? list.length > old.length : !names[list[i].name]) out.push(list[i]);
        }
        return out;
    }

    // First time this session that a layer is seen: catch up with anything edited
    // while the panel, the project or After Effects was closed.
    function firstLook(layer, touch) {
        var key = layerKey(layer);
        if (seenLayer.hasOwnProperty(key)) return false;
        var plan = planMarkers(layer, { first: true });
        var oldKeys = isBaked(layer) && !keysMatch(layer, computeKeys(layer));
        log("  layer \"" + layer.name + "\" in \"" + layer.containingComp.name + "\": tag=" + layer.comment +
            " follows=" + plan.follows + " markers=" + layer.property("ADBE Marker").numKeys + " remembered=" + plan.withParams +
            " segments=" + getSegments(layer.source).list.length + " stale=" + !!plan.stale +
            " add=" + plan.add.length + " missing=[" + plan.missing.join(",") + "] oldKeys=" + oldKeys);
        if (plan.stale || plan.add.length || plan.known !== null || oldKeys) {
            syncLayer(layer, { first: true }, touch);
        }
        seenLayer[key] = layerSig(layer); // only once it worked
        return true;
    }

    // One failing layer must not stop the others, and is tried again on the next ticks.
    var failures = {};
    function guarded(layer, fn) {
        var key = "?";
        try { key = layerKey(layer); if (failures[key] >= 5) return true; fn(); failures[key] = 0; return true; }
        catch (e) {
            failures[key] = (failures[key] ? failures[key] : 0) + 1;
            delete seenLayer[key];
            delete beforeSync[key];
            report = "Sync error: " + errText(e);
            log("  ERROR on layer " + key + ": " + errText(e));
            return false;
        }
    }

    function resetSession() { seenSource = {}; seenLayer = {}; beforeSync = {}; failures = {}; prevComp = null; prevId = null; }

    function autoSyncLayer(layer, added, old, touch) {
        var key = layerKey(layer), sig = layerSig(layer);
        if (beforeSync[key] === sig) { seenLayer[key] = sig; return; } // the user pressed Undo on our sync
        beforeSync[key] = sig;
        syncLayer(layer, { added: added, old: old }, touch);
        seenLayer[key] = layerSig(layer);
        if (seenLayer[key] === sig) beforeSync[key] = null;
    }

    function checkComp(comp, touch) {
        var i, list = getSegments(comp).list, old = seenSource[comp.id];
        var users, ok = true, changed = !!old && sourceSig(old) !== sourceSig(list);
        if (!old || changed) {
            var added = old ? newSegments(old, list) : null;
            users = layersUsing(comp);
            log((changed ? "markers changed in \"" : "first look at \"") + comp.name + "\": " + list.length +
                " markers, " + users.length + " outer layer(s), new=" + (added ? added.length : "-"));
            for (i = 0; i < users.length; i++) {
                ok = guarded(users[i], function () {
                    var L = users[i];
                    if (old && seenLayer.hasOwnProperty(layerKey(L))) autoSyncLayer(L, added, old, touch);
                    else if (old) { syncLayer(L, { added: added, old: old }, touch); seenLayer[layerKey(L)] = layerSig(L); }
                    else firstLook(L, touch);
                }) && ok;
            }
        }
        if (ok) seenSource[comp.id] = list; // otherwise try again on the next tick
        var own = retimedLayers(comp);
        for (i = 0; i < own.length; i++) {
            guarded(own[i], function () {
                if (firstLook(own[i], touch)) return;
                if (seenLayer[layerKey(own[i])] !== layerSig(own[i])) autoSyncLayer(own[i], null, null, touch);
            });
        }
        return changed;
    }

    // Returns true when the active comp's own markers changed.
    function autoSync() {
        if (!app.project || app.project.renderQueue.rendering) return false;
        var path = app.project.file ? app.project.file.fsName : "";
        if (path !== projectPath) {
            resetSession();
            projectPath = path;
            log("project: " + (app.project.file ? app.project.file.displayName : "(not saved)"));
        }
        var c = activeComp(), open = false, changed = false;
        function touch() { if (!open) { app.beginUndoGroup("Marker Retime: auto-sync"); open = true; } }
        try {
            if (prevComp && prevId !== (c ? c.id : null)) { try { checkComp(prevComp, touch); } catch (e) { resetSession(); } } // deleted, or the project was reopened
            var newComp = !!c && prevId !== c.id;
            prevComp = c;
            prevId = c ? c.id : null;
            if (c) changed = checkComp(c, touch);
        } finally { if (open) app.endUndoGroup(); }
        if (open) log("  written to project");
        if (report) return changed; // an error to show
        if (notice) { report = notice; notice = ""; }
        else if (open) report = "Synced " + (new Date()).toTimeString().substr(0, 8);
        else if (c && newComp) report = "Watching \"" + c.name + "\": " + layersUsing(c).length + " outer layer(s)";
        return changed;
    }

    // ---------------- marker actions ----------------

    // Add a named marker inside the precomp at the frame currently shown
    // (or on the active comp if no precomp layer is selected).
    function addSourceMarker() {
        var comp = activeComp();
        if (!comp) { say("Open a comp first."); return; }
        var name = ask("Marker / segment name:", "");
        if (name === null || name === "") return;
        var layers = selectedPrecomps(comp), src = comp, st = comp.time;
        if (layers.length) {
            var L = layers[0];
            src = L.source;
            st = L.timeRemapEnabled
                ? L.property("ADBE Time Remapping").valueAtTime(comp.time, false)
                : (comp.time - L.startTime) * 100 / L.stretch;
        }
        report = "Added \"" + name + "\" in " + src.name;
        var old = getSegments(src).list;
        src.markerProperty.setValueAtTime(st, new MarkerValue(name));
        var list = getSegments(src).list, users = layersUsing(src);
        for (var i = 0; i < users.length; i++) syncLayer(users[i], { added: newSegments(old, list), old: old }, noTouch);
        seenSource[src.id] = list;
    }

    // New marker gets the segment's natural length as its duration:
    // drag the marker's end in the timeline to make that segment faster / slower.
    function addLayerMarker(layer, name, replace, reverse) {
        var comp = layer.containingComp;
        var t = comp.time;
        var lm = layer.property("ADBE Marker");
        var map = getSegments(layer.source).map;
        var seg = map.hasOwnProperty(name) ? map[name] : null;
        if (replace && lm.numKeys > 0) {
            var i = lm.nearestKeyIndex(t);
            if (lm.keyTime(i) > t + 1e-6) i--;
            if (i > 0) lm.removeKey(i);
        } else {
            for (var j = lm.numKeys; j >= 1; j--) {
                if (Math.abs(lm.keyTime(j) - t) < comp.frameDuration / 2) lm.removeKey(j);
            }
        }
        var mv = new MarkerValue(reverse ? name + REV : name);
        if (seg) {
            mv.duration = (seg.end - seg.start) * layer.stretch / 100;
            remember(mv, seg, false);
        }
        lm.setValueAtTime(t, mv);
        if (isBaked(layer)) bake(layer);
    }

    // Copy every source segment to the layer at its original timing.
    function extractAll(layer, replace) {
        var segs = getSegments(layer.source).list;
        var lm = layer.property("ADBE Marker");
        if (replace) while (lm.numKeys > 0) lm.removeKey(lm.numKeys);
        for (var i = 0; i < segs.length; i++) {
            var m = extracted(layer, segs[i]);
            lm.setValueAtTime(m.t, m.mv);
        }
        setKnown(layer, knownText(segs));
        if (isBaked(layer)) bake(layer);
    }

    // ---------------- run wrapper ----------------

    function run(undoName, fn) {
        app.beginUndoGroup(undoName);
        try { fn(); }
        catch (e) { log("ERROR in " + undoName + ": " + errText(e)); say(TAG + " error:\n" + errText(e)); }
        finally { app.endUndoGroup(); }
    }

    // Layers in the active comp that play the precomp shown in the list: the selected ones,
    // else the only one there is. Other selected layers are never touched.
    function targetLayers(srcId) {
        var comp = activeComp(), picked = [], i;
        if (!comp || srcId === null) return [];
        var all = retimedLayers(comp, srcId);
        for (i = 0; i < all.length; i++) if (all[i].selected) picked.push(all[i]);
        if (picked.length) return picked;
        return all.length === 1 ? all : [];
    }

    // Selected layers that were enabled with this panel
    function needPrecomps() {
        var sel = selectedPrecomps(activeComp()), out = [];
        for (var i = 0; i < sel.length; i++) if (isRetimed(sel[i])) out.push(sel[i]);
        if (!out.length) say(sel.length ? NOT_ENABLED : "Select one or more precomp layers.");
        return out;
    }

    // ---------------- UI ----------------

    // Colours, 60-30-10: background / buttons / the one main action. All muted.
    var C = {
        base: [0.122, 0.125, 0.133], surface: [0.184, 0.192, 0.208], hover: [0.227, 0.235, 0.255],
        accent: [0.255, 0.388, 0.439], accentHover: [0.302, 0.447, 0.502],
        text: [0.761, 0.773, 0.792], onAccent: [0.898, 0.918, 0.925], dim: [0.561, 0.580, 0.608]
    };

    // Flat button. kind: "accent" | "surface" | "quiet" (text only until hovered)
    function skin(b, kind, height) {
        b.preferredSize = [60, height];
        b.onDraw = function (state) {
            try {
                var g = this.graphics, W = this.size[0], H = this.size[1];
                var over = !!state && state.mouseOver && !state.leftButtonPressed;
                var fill = C.surface, ink = C.text;
                if (kind === "accent") { fill = over ? C.accentHover : C.accent; ink = C.onAccent; }
                else if (kind === "quiet") { fill = over ? C.surface : C.base; ink = over ? C.text : C.dim; }
                else if (over) fill = C.hover;
                g.newPath();
                g.rectPath(0, 0, W, H);
                g.fillPath(g.newBrush(g.BrushType.SOLID_COLOR, fill));
                var m = g.measureString(this.text, g.font);
                g.drawString(this.text, g.newPen(g.PenType.SOLID_COLOR, ink, 1), Math.round((W - m[0]) / 2), Math.round((H - m[1]) / 2), g.font);
            } catch (e) {
                log("ERROR drawing " + this.text + ": " + errText(e));
                this.onDraw = null; // fall back to the standard button
            }
        };
        return b;
    }
    function tint(el, color) {
        try { el.graphics.foregroundColor = el.graphics.newPen(el.graphics.PenType.SOLID_COLOR, color, 1); } catch (e) {}
        return el;
    }

    function buildUI(thisObj) {
        var w = (thisObj instanceof Panel) ? thisObj
            : new Window("palette", "Marker Retime v" + VERSION, undefined, { resizeable: true });
        w.orientation = "column";
        w.alignChildren = ["fill", "top"];
        w.spacing = 6;
        w.margins = 10;
        try { w.graphics.backgroundColor = w.graphics.newBrush(w.graphics.BrushType.SOLID_COLOR, C.base); } catch (noTint) {}

        function row(gap) {
            var g = w.add("group");
            g.orientation = "row";
            g.alignChildren = ["fill", "center"];
            g.margins = 0;
            g.spacing = gap;
            return g;
        }

        // ---- segments ----
        var top = row(6);
        var bExtract = skin(top.add("button", undefined, "Extract All"), "surface", 24);
        bExtract.helpTip = "Copies every precomp marker onto the layer at its original timing.\n[+SHIFT] Replace existing layer markers.";
        var bRefresh = skin(top.add("button", undefined, "Refresh"), "surface", 24);

        var list = w.add("listbox", undefined, [], { multiselect: false });
        list.alignment = ["fill", "fill"];
        list.preferredSize.height = 150;
        list.minimumSize.height = 80;
        list.helpTip = "Click a segment to add it at the current time.\n[+SHIFT] Replace existing  [+ALT] Reverse";
        tint(w.add("statictext", undefined, "Shift: replace     Alt: reverse"), C.dim);

        // ---- layer ----
        var bEnable = skin(w.add("button", undefined, "Enable / Update"), "accent", 28);
        bEnable.helpTip = "Applies retiming to the selected precomp layers.\nNothing selected: updates every retimed layer that uses, or is in, the active comp.\nNew precomp markers are added at the same time as in the precomp.\n[+SHIFT] Also reset all marker lengths to 100% speed.";
        var act = row(6);
        var bAdd = skin(act.add("button", undefined, "Add Marker"), "surface", 24);
        bAdd.helpTip = "Adds a named marker inside the selected precomp at the frame currently shown.\nNo precomp selected: adds a comp marker.";
        var bRemove = skin(act.add("button", undefined, "Remove"), "surface", 24);
        bRemove.helpTip = "Removes retiming from the selected layers.";

        // ---- options ----
        var modes = row(12);
        modes.alignChildren = ["left", "center"];
        var rbLive = tint(modes.add("radiobutton", undefined, "Live"), C.text);
        rbLive.helpTip = "Expression on Time Remap: follows marker edits at once.";
        var rbBake = tint(modes.add("radiobutton", undefined, "Bake"), C.text);
        rbBake.helpTip = "Real keyframes: fastest to render.";
        if (getSetting("mode", "bake") === "live") rbLive.value = true; else rbBake.value = true;
        rbLive.onClick = function () { saveSetting("mode", "live"); };
        rbBake.onClick = function () { saveSetting("mode", "bake"); };
        var cbAuto = tint(modes.add("checkbox", undefined, "Auto-sync"), C.text);
        cbAuto.helpTip = "Picks up precomp marker edits when the pointer enters this panel.";
        cbAuto.value = getSetting("autoSync", "1") === "1";
        cbAuto.onClick = function () { saveSetting("autoSync", cbAuto.value ? "1" : "0"); };

        // ---- project and version ----
        var foot = row(6);
        var bAll = skin(foot.add("button", undefined, "Update All"), "quiet", 22);
        bAll.helpTip = "Re-syncs every retimed layer in every comp of the project.\n[+SHIFT] Also reset all marker lengths to 100% speed.";
        var bUpd = skin(foot.add("button", undefined, "Check Version"), "quiet", 22);
        bUpd.helpTip = "Looks for a new version of this panel and installs it.\nAlso checked once a day while this panel is used.";
        var stat = tint(w.add("statictext", undefined, "v" + VERSION, { truncate: "end" }), C.dim);

        // The list shows the selected precomp's markers. With nothing selected it shows the
        // active comp's own markers, or simply keeps what it had.
        var listSrc = null, listSig = null, listComp = null, listItem = null;

        function listSource() {
            var comp = activeComp(), i;
            if (!comp) return null;
            var own = retimedLayers(comp);
            for (i = 0; i < own.length; i++) if (own[i].selected) return own[i].source;
            if (listItem && listComp === comp.id) {
                try { for (i = 0; i < own.length; i++) if (own[i].source.id === listItem.id) return listItem; } catch (gone) {}
            }
            if (own.length) {
                for (i = 1; i < own.length; i++) if (own[i].source.id !== own[0].source.id) return null;
                return own[0].source;
            }
            return layersUsing(comp).length ? comp : null; // inside a precomp used by an enabled layer
        }

        function fillList(force) {
            var src = listSource(), now = activeComp();
            if (src && now) listComp = now.id;
            var segs = src ? getSegments(src).list : [];
            var sig = src ? src.id + "|" + sourceSig(segs) : "none";
            if (sig === listSig && !force) return;
            listSig = sig;
            listSrc = src ? src.id : null;
            listItem = src;
            busy = true;
            try {
                list.removeAll();
                if (!src) list.add("item", "Select a precomp layer, then Enable");
                for (var i = 0; i < segs.length; i++) {
                    var it = list.add("item", segs[i].name);
                    it.segName = segs[i].name;
                }
            } finally { busy = false; }
        }

        function status(text) { stat.text = "v" + VERSION + " | " + text; stat.helpTip = stat.text; }

        var busy = false;
        list.onChange = function () {
            if (busy || !list.selection) return;
            var name = list.selection.segName;
            var ks = ScriptUI.environment.keyboardState;
            var replace = ks.shiftKey, reverse = ks.altKey;
            busy = true;
            try { list.selection = null; } finally { busy = false; }
            wake();
            if (!name) { say(NOT_ENABLED); return; }
            var comp = activeComp(), layers = targetLayers(listSrc);
            log("click \"" + name + "\" in \"" + (comp ? comp.name : "-") + "\" at " + (comp ? comp.time.toFixed(3) : "-") + ": " + layers.length + " layer(s)");
            if (!layers.length) {
                say(comp && comp.id === listSrc
                    ? "You are inside the precomp. Open the outer comp, then click a segment to add it to the layer."
                    : "Select the layer to add \"" + name + "\" to, then click again.");
                return;
            }
            var done = 0;
            run("Add Retime Marker", function () {
                for (var i = 0; i < layers.length; i++) {
                    addMarkerTo(layers[i], name, replace, reverse);
                    done++;
                }
            });
            if (done) status("Added \"" + name + "\" to " + (done === 1 ? layers[0].name : done + " layers"));
            seenAfterClick(layers);
        };
        function seenAfterClick(layers) {
            try { for (var i = 0; i < layers.length; i++) log("  \"" + layers[i].name + "\" now has " + layers[i].property("ADBE Marker").numKeys + " markers"); } catch (e) {}
        }
        function addMarkerTo(layer, name, replace, reverse) {
            unlocked(layer, function () { addLayerMarker(layer, name, replace, reverse); });
        }

        bAdd.onClick = function () {
            wake();
            report = "";
            run("Add Marker", addSourceMarker);
            if (report) status(report);
            fillList();
        };

        function updateLayers(layers, reset, useRadio) {
            run("Update Retiming", function () {
                for (var i = 0; i < layers.length; i++) {
                    var on = isRetimed(layers[i]);
                    if (useRadio && !on && !mayTakeOver(layers[i])) continue;
                    if (useRadio && (!on || rbBake.value !== isBaked(layers[i]))) setMode(layers[i], rbBake.value ? "bake" : "live");
                    syncLayer(layers[i], { force: true, reset: reset, fill: true, enable: useRadio }, noTouch);
                }
            });
        }
        function mayTakeOver(layer) {
            if (!layer.timeRemapEnabled) return true;
            var x = layer.property("ADBE Time Remapping").expression;
            if (x.indexOf("// " + TAG) === 0) return true;
            if (x === "" && (!rbBake.value || layer.property("ADBE Time Remapping").numKeys <= 2)) return true;
            return confirm("\"" + layer.name + "\" already has its own Time Remap animation. Replace it?");
        }
        function setMode(layer, mode) { unlocked(layer, function () { setModeTag(layer, mode); }); }

        bEnable.onClick = function () {
            wake();
            var reset = ScriptUI.environment.keyboardState.shiftKey;
            var comp = activeComp(), layers = selectedPrecomps(comp), picked = layers.length > 0;
            if (!picked && comp) layers = layersUsing(comp).concat(retimedLayers(comp));
            if (!layers.length) { say("Select one or more precomp layers."); return; }
            updateLayers(layers, reset, picked);
            fillList(true);
        };

        bAll.onClick = function () {
            wake();
            var reset = ScriptUI.environment.keyboardState.shiftKey, layers = [];
            for (var i = 1; i <= app.project.numItems; i++) {
                if (app.project.item(i) instanceof CompItem) layers = layers.concat(retimedLayers(app.project.item(i)));
            }
            if (!layers.length) { say("No retimed layers in this project."); return; }
            updateLayers(layers, reset, false);
        };

        bRemove.onClick = function () {
            var layers = needPrecomps();
            if (!layers.length) return;
            run("Remove Retiming", function () {
                for (var i = 0; i < layers.length; i++) removeRetiming(layers[i]);
            });
            fillList(true);
        };

        bExtract.onClick = function () {
            wake();
            var replace = ScriptUI.environment.keyboardState.shiftKey;
            var layers = needPrecomps();
            if (!layers.length) return;
            run("Extract All Markers", function () {
                for (var i = 0; i < layers.length; i++) extractAll(layers[i], replace);
            });
        };

        bRefresh.onClick = fillList;

        // ---- updates ----
        function doUpdate(manual) {
            var r = checkUpdate();
            log("update check: " + r.status + ", " + r.msg);
            if (r.status !== "error") saveSetting("lastCheck", (new Date()).getTime());
            stat.text = r.msg;
            stat.helpTip = r.msg;
            if (manual && r.status !== "updated") say(r.msg);
            if (r.status !== "updated") return;
            // Restart from the new copy without restarting After Effects.
            if (w instanceof Panel) clearPanel(w); else w.close();
            if (!runCached(thisObj)) buildUI(thisObj);
        }
        bUpd.onClick = function () {
            if (!updateUrl()) {
                var u = ask("Address of Marker_Retime.jsx on your domain (https):", "https://");
                if (!u) return;
                if (!urlOk(u)) { say("Please enter a full https address, without ? or spaces."); return; }
                saveSetting("updateUrl", u);
            }
            doUpdate(true);
        };

        // ---- picking up marker edits: only when this panel is used ----
        var updateAsked = false, lastWake = 0;
        var myId = (typeof G.MarkerRetimeId === "number" ? G.MarkerRetimeId : 0) + 1;
        G.MarkerRetimeId = myId; // silences an older copy still attached to this panel

        function wake() {
            if (G.MarkerRetimeId !== myId) return;
            var now = (new Date()).getTime();
            if (now - lastWake < 700 || !activeComp()) return;
            lastWake = now;
            try {
                report = "";
                if (cbAuto.value) autoSync();
                fillList();
                if (report) status(report);
                if (!updateAsked && getSetting("autoUpdate", "1") === "1" && updateUrl()) {
                    updateAsked = true;
                    if (now - parseFloat(getSetting("lastCheck", "0")) > 86400000) doUpdate(false);
                }
            } catch (e) {
                log("ERROR in sync: " + errText(e));
                try { status("Sync error: " + errText(e)); } catch (e2) {}
            }
        }
        log("---- panel opened, v" + VERSION + ", After Effects " + app.version);
        w.onActivate = wake;
        try { w.addEventListener("mouseover", wake); } catch (noEvents) {}
        bRefresh.onClick = function () { wake(); fillList(true); };

        w.onResizing = w.onResize = function () { this.layout.resize(); };
        fillList();

        if (w instanceof Window) { w.center(); w.show(); }
        else { w.layout.layout(true); }
    }

    if (G.MarkerRetimeHost) thisObj = G.MarkerRetimeHost.host; // started by an older copy
    else if (runCached(thisObj)) return;

    buildUI(thisObj);

})(this);
// END_OF_MARKER_RETIME
