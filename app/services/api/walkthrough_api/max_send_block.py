"""The "Send to walkthrough..." additions to a version's 3ds Max script (docs/boxes/BE-DESIGN.md BE-5.2 B, BE-10.3; step
BE, written by the scaffold BE0 on 24 Nov 2026). Pure: bytes in, bytes out; no store, no model, no builder import.

    script = add_send(stored_script, prefix, project_id, version, model_sha1, stamp)

The download of a version's 3ds Max script stays a transform of the stored script (BE-5.2): B, these additions, is
applied first, always when the version has furniture boxes; A, the edits (max_edits.py, step BE2), after it. B is
constant for a version (no revision in `<PX>_wtInfo`), so a save never changes it. It inserts four things, each at an
anchor that must occur exactly once (else ScriptMismatch: the download answers 500 store_error "the 3ds Max script does
not match its model", as BX's counted match):

  1. before the line `fn <PX>_furnAll =`: the block SEND_BLOCK (a comment for the 3D team, `<PX>_wtInfo`, the functions);
  2. as the last line of `<PX>_furnAll`'s body (before its closing `)`): `    <PX>_wtMarkAll()`, so Build and
     "Furniture boxes only" mark what they built; the body may be empty (every drawn box deleted, BX);
  3. after `        button fap "Apply furniture heights" width:300`: `        button wtSend "Send to walkthrough..." width:300`;
  4. before the rollout's closing `)` (the line before `createDialog <PX>_UI`): `    on wtSend pressed do <PX>_wtSend()`.

Every stored line is kept, in order; the script stays ASCII with CRLF line ends. The MAXScript is kept thin: every number
it writes is read back and worked out by the API (max_send.py, step BE2). What the button writes is listed key by key in
`app/fixtures/boxes/max-send/keys.json` (test_be_max_send_block.py holds the two together). [untested in 3ds Max: the 3D
team's run, BE-13 risk 1; docs/boxes/for-3d-team/FOR_3D_TEAM.md lists what to try.]

Choices made here where BE-10.3 is silent (docs/contract-issues/BE0.md section 4):
* The button asks where to save and opens the file before it changes anything, so a cancel or a folder it cannot write to
  leaves the scene as it was. There is no `return` anywhere: each entry point is a `try ... catch` around a function of
  its own (MAXScript implements return with an exception).
* Names recorded in user properties carry a prefix, `n:<name>` (`<PX>_wtName`, `<PX>_wtKeyName`), and the point's
  identity is one property of four words (`<PX>_wtIdentity`), because getUserProp turns a value that reads as a number
  into a number (a stamp of twelve digits would come back as 1.23457e+11).
* A copy keeps the property `<PX>_wtCopyOf` (what it was copied from: a key or an id; `none` for a box made in 3ds Max),
  so every later Send still says it is a copy; `keyNew` is true only on the Send that gave the key.
* `<PX>_base` of a box moved to another floor is its pivot's z above that floor's level (what "Update levels and heights"
  adds back), the floor is chosen by its lowest point (`o.min.z` + 0.05 m).
* `<PX>_wtBuilt` is 15 numbers as text: the 12 of `objectTransform` row by row, then the Box's width, length and height.
* The file is written through one `format` call per JSON object, whose template holds every key and punctuation mark,
  so the test can parse each template as JSON (`%` -> a value) and compare its keys with keys.json.
"""
from __future__ import annotations

import re

FORMAT = 'walkthrough-max-send/1'

_PREFIX = re.compile(r'[A-Za-z][A-Za-z0-9]*')
_PROJECT = re.compile(r'[a-z0-9][a-z0-9-]{1,62}')
_SHA1 = re.compile(r'[0-9a-f]{40}')
_STAMP = re.compile(r'[0-9a-f]{12}')


class ScriptMismatch(ValueError):
    """The stored script does not have one of the Send additions' anchors exactly once (or has the additions already)."""


# ---- the MAXScript (prefix __PX__, the identity __WTINFO__); ASCII only, written with LF here and CRLF in the script ----
SEND_BLOCK = r'''-- =====================================================================================================================
-- Send to walkthrough (added by the walkthrough app to the 3ds Max script of every version with furniture; 24 Nov 2026).
-- The button "Send to walkthrough..." in this window writes one small .json file. Staff open it with "From 3ds Max..." on
-- the version's page in the walkthrough app: it lists what you moved, turned, resized, deleted, copied or added, and
-- applies it to that version there.
--   * Build (and "Furniture boxes only") marks every furniture box it makes: __PX___wtBuilt (where and how big it was
--     built) and __PX___wtName (its name then). A hidden point __PX___WALKTHROUGH on layer __PX___Datums keeps this
--     download's project, version and model, a key of its own for this scene and the ids it built. Build also makes the
--     furniture layer of every floor and kind (__PX___L1_Furn_Seat ...), empty ones too.
--   * Send reads every furniture box: the boxes Build made, boxes copied from them (Shift+drag, Edit > Clone), and every
--     Box on a __PX___<floor>_Furn_<Kind> layer (to make a box for a new piece: set that layer current, then make a Box).
--     A Box on any other layer is not read: the message names it. Before it writes the file, Send gives each new box and
--     each copy a key (__PX___wtKey), and a box you moved to another floor its new __PX___floor and __PX___base, so that
--     "Update levels and heights" keeps it there. SAVE THE SCENE AFTER A SEND, so that the next Send knows those boxes.
--   * After 3ds Max was closed: open the scene, run this script again and press Send. Do not press Build.
--   * To bring staff's later edits into a scene: Send, staff apply it, download the script again, delete the
--     __PX___*_Furn_* objects, tick "Furniture boxes only" and press Build.
-- Move, turn (about Z), resize (Modify panel or Scale), delete, copy, group, rename and hide as you like. Kinds and names
-- are changed in the app: a Box on a furniture layer takes that layer's kind, a copy its original's. All the arithmetic
-- is done by the walkthrough app. Nothing here converts, collapses or adds a modifier: the boxes stay live Box objects.
-- =====================================================================================================================
global __PX___wtInfo = __WTINFO__
global __PX___wtFile = undefined
global __PX___furnSceneLevels
-- A user property as text, or undefined
fn __PX___wtProp o k =
(
    local v = getUserProp o k
    if v == undefined then undefined else (v as string)
)
-- A whole number from a user property's text, or undefined
fn __PX___wtIntOf v = (if v == undefined then undefined else ((v as string) as integer))
-- A whole number for the file, or null
fn __PX___wtInt v =
(
    local n = __PX___wtIntOf v
    if n == undefined then "null" else (n as string)
)
-- A text for the file: quotes and backslashes escaped; control characters and anything outside plain ASCII as ?; null
fn __PX___wtStr s =
(
    if s == undefined then "null"
    else
    (
        local t = s as string
        local plain = true
        for i = 1 to t.count do
        (
            local n = bit.charAsInt t[i]
            if n < 32 or n > 126 do plain = false
        )
        if not plain do
        (
            local q = stringStream ""
            for i = 1 to t.count do
            (
                local n = bit.charAsInt t[i]
                if n < 32 or n > 126 then format "?" to:q else format "%" t[i] to:q
            )
            t = q as string
        )
        t = substituteString t "\\" "\\\\"
        t = substituteString t "\"" "\\\""
        "\"" + t + "\""
    )
)
-- A number for the file, 5 decimals; null for one that is not finite (3ds Max does not give one for a box)
fn __PX___wtNum v =
(
    local s = formattedPrint (v as float) format:".5f"
    if matchPattern s pattern:"*n*" then "null" else s
)
fn __PX___wtP3 p = ("[" + (__PX___wtNum p.x) + ", " + (__PX___wtNum p.y) + ", " + (__PX___wtNum p.z) + "]")
-- A box's build mark: the 12 numbers of its objectTransform, row by row, then its Box's width, length and height
fn __PX___wtMarkOf o =
(
    local m = o.objectTransform
    local b = o.baseObject
    local q = stringStream ""
    for r in #(m.row1, m.row2, m.row3, m.row4) do format "% % % " (formattedPrint r.x format:".5f") (formattedPrint r.y format:".5f") (formattedPrint r.z format:".5f") to:q
    if (classOf b) == Box then format "% % %" (formattedPrint b.width format:".5f") (formattedPrint b.length format:".5f") (formattedPrint b.height format:".5f") to:q
    else format "none none none" to:q
    q as string
)
-- The hidden point that records which download built this scene, made when it is missing
fn __PX___wtPoint =
(
    local pt = getNodeByName "__PX___WALKTHROUGH"
    if pt == undefined do
    (
        pt = point name:"__PX___WALKTHROUGH" size:1.0 pos:[0.0, 0.0, 0.0]
        pt.isHidden = true
        pt.ignoreExtents = true
        (__PX___layer "__PX___Datums").addNode pt
    )
    pt
)
-- A new key for this scene: a random number and the time, so that two scenes do not share one
fn __PX___wtNewKey =
(
    seed (timeStamp())
    local h = 0.0
    local lt = localTime
    for i = 1 to lt.count do h = mod (h * 31.0 + (bit.charAsInt lt[i])) 1000003.0
    "k" + (bit.intAsHex (random 1048576 268435455)) + (bit.intAsHex (h as integer))
)
-- The point's properties, replaced (never appended): this download's identity (project, version, model sha1, stamp),
-- the scene's key, the number of the next key, and the ids built, 40 to a property
fn __PX___wtSetPoint pt sceneKey nextKey ids =
(
    setUserPropBuffer pt ""
    setUserProp pt "__PX___wtIdentity" (__PX___wtInfo[1] + " " + (__PX___wtInfo[2] as string) + " " + __PX___wtInfo[3] + " " + __PX___wtInfo[4])
    setUserProp pt "__PX___wtSceneKey" sceneKey
    setUserProp pt "__PX___wtNextKey" nextKey
    local parts = 0
    local i = 1
    while i <= ids.count do
    (
        local q = stringStream ""
        local upto = i + 39
        if upto > ids.count do upto = ids.count
        for j = i to upto do format (if j == i then "%" else " %") ids[j] to:q
        parts += 1
        setUserProp pt ("__PX___wtBuilt_" + (parts as string)) (q as string)
        i += 40
    )
    setUserProp pt "__PX___wtBuiltParts" parts
)
-- Build's marks (run as the last line of __PX___furnAll): every box built gets __PX___wtBuilt and __PX___wtName, the
-- point is written again with a new scene key, and every floor's furniture layers are made, empty ones too
fn __PX___wtMarkRun =
(
    local ids = #()
    for o in __PX___nodes where isValidNode o and (getUserProp o "__PX___furnId") != undefined do
    (
        setUserProp o "__PX___wtBuilt" (__PX___wtMarkOf o)
        setUserProp o "__PX___wtName" ("n:" + o.name)
        append ids ((getUserProp o "__PX___furnId") as string)
    )
    __PX___wtSetPoint (__PX___wtPoint()) (__PX___wtNewKey()) 1 ids
    for fk in __PX___furnFloors do for lk in __PX___furnLayers do __PX___layer ("__PX___" + fk + "_Furn_" + lk)
    ids.count
)
-- A fault here never stops a build: it is printed in the MAXScript Listener
fn __PX___wtMarkAll =
(
    try (__PX___wtMarkRun())
    catch (format "__PX__ Send to walkthrough: the build marks were not written (%). The build went on.\n" (getCurrentException()))
)
-- What a row is known by: "k <key>", else "i <id>", else "" (a box made in 3ds Max that was never sent)
fn __PX___wtIdent o =
(
    local k = getUserProp o "__PX___wtKey"
    if k != undefined then ("k " + (k as string))
    else
    (
        local f = getUserProp o "__PX___furnId"
        if f != undefined then ("i " + (f as string)) else ""
    )
)
-- Of the rows known by one key or id, the one that keeps it: the row whose name is still the name recorded for it (a
-- copy gets a new name), else the oldest object (the lowest handle)
fn __PX___wtOwner rows members =
(
    local own = undefined
    for m in members where own == undefined do
    (
        local o = rows[m]
        local rec = __PX___wtProp o "__PX___wtKeyName"
        if rec == undefined do rec = __PX___wtProp o "__PX___wtName"
        if rec != undefined and rec == ("n:" + o.name) do own = m
    )
    if own == undefined do
    (
        local best = undefined
        for m in members do
        (
            local h = rows[m].inode.handle
            if best == undefined or h < best do
            (
                best = h
                own = m
            )
        )
    )
    own
)
-- A new key of this scene for a row, its name now, and what it was copied from (a key or an id; none: made in 3ds Max)
fn __PX___wtGiveKey o newKey copyOf =
(
    setUserProp o "__PX___wtKey" newKey
    setUserProp o "__PX___wtKeyName" ("n:" + o.name)
    setUserProp o "__PX___wtCopyOf" copyOf
)
-- The rows: every object with __PX___furnId or __PX___wtKey, and every Box on a __PX___<floor>_Furn_<Kind> layer; the
-- other Box objects go to skipped (the message names them)
fn __PX___wtRows skipped =
(
    local rows = #()
    for o in objects do
    (
        local isBox = (classOf o.baseObject) == Box
        if (getUserProp o "__PX___furnId") != undefined or (getUserProp o "__PX___wtKey") != undefined or (isBox and (matchPattern o.layer.name pattern:"__PX___*_Furn_*")) then append rows o
        else if isBox do append skipped o
    )
    rows
)
fn __PX___wtTimeText =
(
    local s = localTime
    try
    (
        local t = getLocalTime()
        s = (formattedPrint t[1] format:"04d") + "-" + (formattedPrint t[2] format:"02d") + "-" + (formattedPrint t[4] format:"02d") + "T" + (formattedPrint t[5] format:"02d") + ":" + (formattedPrint t[6] format:"02d") + ":" + (formattedPrint t[7] format:"02d")
    )
    catch ()
    s
)
fn __PX___wtFileName =
(
    local stamp = ""
    try
    (
        local t = getLocalTime()
        stamp = "_" + (formattedPrint t[1] format:"04d") + (formattedPrint t[2] format:"02d") + (formattedPrint t[4] format:"02d") + "-" + (formattedPrint t[5] format:"02d") + (formattedPrint t[6] format:"02d")
    )
    catch ()
    __PX___wtInfo[1] + "_v" + (__PX___wtInfo[2] as string) + "_send" + stamp + ".json"
)
fn __PX___wtMaxVersion =
(
    local v = maxVersion()
    (v[1] as string) + (if v.count >= 8 then (" " + (v[8] as string)) else "")
)
fn __PX___wtScriptJson =
(
    local q = stringStream ""
    format "{\"project\": %, \"version\": %, \"modelSha1\": %, \"stamp\": %}" (__PX___wtStr __PX___wtInfo[1]) (__PX___wtInt __PX___wtInfo[2]) (__PX___wtStr __PX___wtInfo[3]) (__PX___wtStr __PX___wtInfo[4]) to:q
    q as string
)
-- The point as it is after this Send; madeBySend: this Send made it (a scene built before the button: no ids built)
fn __PX___wtPointJson pt madeBySend =
(
    local idn = filterString ((__PX___wtProp pt "__PX___wtIdentity") as string) " "
    if idn.count != 4 do idn = #(undefined, undefined, undefined, undefined)
    local parts = __PX___wtIntOf (__PX___wtProp pt "__PX___wtBuiltParts")
    if parts == undefined do parts = 0
    local ids = #()
    for k = 1 to parts do
    (
        local v = __PX___wtProp pt ("__PX___wtBuilt_" + (k as string))
        if v != undefined do join ids (filterString v " ")
    )
    local b = stringStream ""
    for j = 1 to ids.count do format (if j == 1 then "%" else ", %") (__PX___wtStr ids[j]) to:b
    local q = stringStream ""
    format "{\"project\": %, \"version\": %, \"modelSha1\": %, \"stamp\": %, \"sceneKey\": %, \"nextKey\": %, \"built\": [%], \"madeBySend\": %}" (__PX___wtStr idn[1]) (__PX___wtInt idn[2]) (__PX___wtStr idn[3]) (__PX___wtStr idn[4]) (__PX___wtStr (__PX___wtProp pt "__PX___wtSceneKey")) (__PX___wtInt (__PX___wtProp pt "__PX___wtNextKey")) (b as string) (madeBySend as string) to:q
    q as string
)
-- The levels the Send used, floor by floor: as the scene has them (the most common level of the objects that carry
-- __PX___floor and __PX___base), else the window's
fn __PX___wtLevelsJson =
(
    local q = stringStream ""
    for f = 1 to __PX___furnFloors.count do
    (
        if f > 1 do format ", " to:q
        format "{\"floor\": %, \"index\": %, \"level\": %}" (__PX___wtStr __PX___furnFloors[f]) (f as string) (__PX___wtNum __PX___furnLevels[f]) to:q
    )
    "[" + (q as string) + "]"
)
fn __PX___wtSkippedJson skipped =
(
    local q = stringStream ""
    for j = 1 to skipped.count do
    (
        if j > 1 do format ", " to:q
        format "{\"name\": %, \"layer\": %}" (__PX___wtStr skipped[j].name) (__PX___wtStr skipped[j].layer.name) to:q
    )
    "[" + (q as string) + "]"
)
-- One row of the file. tm = objectTransform (the geometry's own frame: groups, parents and a moved pivot included), wlh =
-- the Box's own width, length and height, bbox = the bounding box in the tm's frame for an object that is not a Box
fn __PX___wtRowJson q o isNew floorProp floorNow =
(
    local b = o.baseObject
    local isBox = (classOf b) == Box
    local nm = __PX___wtProp o "__PX___wtName"
    if nm != undefined and (substring nm 1 2) == "n:" do nm = substring nm 3 -1
    local cp = __PX___wtProp o "__PX___wtCopyOf"
    if cp == "none" do cp = undefined
    local m = o.objectTransform
    local wlh = "null"
    if isBox do wlh = "[" + (__PX___wtNum b.width) + ", " + (__PX___wtNum b.length) + ", " + (__PX___wtNum b.height) + "]"
    local bb = "null"
    if not isBox do
    (
        try
        (
            local mm = nodeGetBoundingBox o m
            bb = "[" + (__PX___wtP3 mm[1]) + ", " + (__PX___wtP3 mm[2]) + "]"
        )
        catch ()
    )
    format "{\"id\": %, \"key\": %, \"keyNew\": %, \"copyOf\": %, \"node\": %, \"name\": %, \"builtName\": %, \"layer\": %, \"cls\": %, \"family\": %, \"furnKind\": %, \"floorProp\": %, \"floorNow\": %, \"built\": %, \"tm\": [%, %, %, %], \"wlh\": %, \"bbox\": %, \"hidden\": %}" (__PX___wtStr (__PX___wtProp o "__PX___furnId")) (__PX___wtStr (__PX___wtProp o "__PX___wtKey")) (isNew as string) (__PX___wtStr cp) (o.inode.handle as string) (__PX___wtStr o.name) (__PX___wtStr nm) (__PX___wtStr o.layer.name) (__PX___wtStr ((classOf b) as string)) (__PX___wtStr (__PX___wtProp o "__PX___family")) (__PX___wtStr (__PX___wtProp o "__PX___furnKind")) (__PX___wtInt floorProp) (__PX___wtInt floorNow) (__PX___wtStr (__PX___wtProp o "__PX___wtBuilt")) (__PX___wtP3 m.row1) (__PX___wtP3 m.row2) (__PX___wtP3 m.row3) (__PX___wtP3 m.row4) wlh bb (o.isHidden as string) to:q
)
-- The Send itself, into the open file f: the levels, the rows, the keys, the floors, the file, the message
fn __PX___wtSendTo f fpath =
(
    local t0 = timeStamp()
    local datum = undefined
    for o in objects where o.name == "__PX___ORIGIN_DWG" do datum = o
    __PX___furnSetLevels()
    __PX___furnSceneLevels()
    local skipped = #()
    local rows = __PX___wtRows skipped
    -- the point; a scene built before the button gets it now (this download's identity, no ids built)
    local pt = getNodeByName "__PX___WALKTHROUGH"
    local made = (pt == undefined)
    if made do
    (
        pt = __PX___wtPoint()
        __PX___wtSetPoint pt (__PX___wtNewKey()) 1 #()
    )
    local sceneKey = __PX___wtProp pt "__PX___wtSceneKey"
    if sceneKey == undefined or sceneKey == "" do
    (
        sceneKey = __PX___wtNewKey()
        setUserProp pt "__PX___wtSceneKey" sceneKey
    )
    local nextKey = __PX___wtIntOf (__PX___wtProp pt "__PX___wtNextKey")
    if nextKey == undefined or nextKey < 1 do nextKey = 1
    -- keys: rows known by one key or id come together when sorted; in each group of two or more, every row but its owner
    -- is a copy and gets a key; a row known by nothing is a box made in 3ds Max and gets a key
    local ident = for o in rows collect (__PX___wtIdent o)
    local keyNew = for o in rows collect false
    local order = for r = 1 to rows.count where ident[r] != "" collect (ident[r] + "|" + (formattedPrint r format:"07d"))
    sort order
    local gi = 1
    while gi <= order.count do
    (
        local g = substring order[gi] 1 (order[gi].count - 8)
        local gj = gi + 1
        while gj <= order.count and (substring order[gj] 1 (order[gj].count - 8)) == g do gj += 1
        if gj - gi > 1 do
        (
            local members = for e = gi to gj - 1 collect ((substring order[e] (order[e].count - 6) 7) as integer)
            local own = __PX___wtOwner rows members
            for m in members where m != own do
            (
                __PX___wtGiveKey rows[m] (sceneKey + "-" + (nextKey as string)) (substring g 3 -1)
                nextKey += 1
                keyNew[m] = true
            )
        )
        gi = gj
    )
    for r = 1 to rows.count where ident[r] == "" do
    (
        __PX___wtGiveKey rows[r] (sceneKey + "-" + (nextKey as string)) "none"
        nextKey += 1
        keyNew[r] = true
    )
    setUserProp pt "__PX___wtNextKey" nextKey
    -- floors: the highest level at or below a row's lowest point + 0.05 m; a box now on another floor (or a new box) gets
    -- __PX___floor and __PX___base (its pivot above that level), so that "Update levels and heights" keeps it there
    local floorProp = #()
    local floorNow = #()
    for r = 1 to rows.count do
    (
        local o = rows[r]
        local fp = __PX___wtIntOf (getUserProp o "__PX___floor")
        floorProp[r] = fp
        floorNow[r] = fp
        local zb = o.min.z
        local fi = 0
        local best = undefined
        for lf = 1 to __PX___furnLevels.count where __PX___furnLevels[lf] <= zb + 0.05 do
        (
            if best == undefined or __PX___furnLevels[lf] > best do
            (
                best = __PX___furnLevels[lf]
                fi = lf
            )
        )
        if fi > 0 and fi != fp do
        (
            setUserProp o "__PX___floor" fi
            setUserProp o "__PX___base" (o.pos.z - __PX___furnLevels[fi])
            floorNow[r] = fi
        )
    )
    -- the file
    local q = stringStream ""
    format "{\"format\": %, \"sentAt\": %, \"scene\": %, \"maxVersion\": %, \"units\": %, \"prefix\": %, \"script\": %, \"point\": %, \"datum\": %, \"levels\": %, \"skipped\": %, \"rows\": [\n" (__PX___wtStr "walkthrough-max-send/1") (__PX___wtStr (__PX___wtTimeText())) (__PX___wtStr maxFileName) (__PX___wtStr (__PX___wtMaxVersion())) (__PX___wtStr "meters") (__PX___wtStr "__PX__") (__PX___wtScriptJson()) (__PX___wtPointJson pt made) (if datum == undefined then "null" else (__PX___wtP3 datum.pos)) (__PX___wtLevelsJson()) (__PX___wtSkippedJson skipped) to:q
    for r = 1 to rows.count do
    (
        if r > 1 do format ",\n" to:q
        __PX___wtRowJson q rows[r] keyNew[r] floorProp[r] floorNow[r]
    )
    format "\n]}\n" to:q
    format "%" (q as string) to:f
    close f
    __PX___wtFile = undefined
    -- the message
    local nNew = 0
    local nCopies = 0
    local touched = 0
    for r = 1 to rows.count do
    (
        if keyNew[r] do (if (__PX___wtProp rows[r] "__PX___wtCopyOf") == "none" then nNew += 1 else nCopies += 1)
        if keyNew[r] or floorNow[r] != floorProp[r] do touched += 1
    )
    local sk = ""
    for j = 1 to skipped.count where j <= 10 do sk += (if j > 1 then ", " else "") + skipped[j].name + " on layer " + skipped[j].layer.name
    if skipped.count > 10 do sk += ", and " + ((skipped.count - 10) as string) + " more"
    local msg = "Read " + (rows.count as string) + " boxes (" + (nNew as string) + " new, " + (nCopies as string) + " copies" + (if skipped.count > 0 then ("; skipped: " + sk) else "") + "). Saved to " + fpath + "."
    if touched > 0 then msg += "\n" + (touched as string) + " boxes got a key or a new floor: save the scene now."
    else msg += "\nNothing in this scene was changed."
    format "__PX__ SEND TO WALKTHROUGH: % boxes in % s, % skipped, saved to %\n" rows.count ((timeStamp() - t0) / 1000.0) skipped.count fpath
    messageBox msg title:"Send to walkthrough"
    rows.count
)
fn __PX___wtSendRun =
(
    if abs(units.systemScale - 1.0) > 0.0001 or units.systemType != #meters then
    (
        messageBox "This scene's System Units are not metres, so the walkthrough app would read the boxes at the wrong size. Nothing was written and nothing in this scene has been changed." title:"Send to walkthrough"
    )
    else
    (
        local dir = maxFilePath
        if dir == "" do dir = getDir #export
        if dir.count > 0 and dir[dir.count] != "\\" and dir[dir.count] != "/" do dir += "\\"
        local fpath = getSaveFileName caption:"Send to walkthrough: save the file for the walkthrough app" filename:(dir + (__PX___wtFileName())) types:"Send to walkthrough file (*.json)|*.json|"
        if fpath == undefined then messageBox "Nothing was written and nothing in this scene has been changed." title:"Send to walkthrough"
        else
        (
            try (__PX___wtFile = createFile fpath encoding:#utf8 writeBOM:false) catch (__PX___wtFile = createFile fpath)
            if __PX___wtFile == undefined then messageBox ("This file could not be written: " + fpath + "\nNothing in this scene has been changed. Choose another folder and send again.") title:"Send to walkthrough"
            else __PX___wtSendTo __PX___wtFile fpath
        )
    )
)
-- The button "Send to walkthrough...": a fault is shown in a message box
fn __PX___wtSend =
(
    try (__PX___wtSendRun())
    catch
    (
        try (if __PX___wtFile != undefined do close __PX___wtFile) catch ()
        __PX___wtFile = undefined
        messageBox ("Send to walkthrough stopped: " + (getCurrentException()) + "\nThe file is not complete: do not give it to staff. Please send the text of the MAXScript Listener to the walkthrough team.") title:"Send to walkthrough"
    )
)'''

MARK_LINE = '    __PX___wtMarkAll()'
BUTTON_LINE = '        button wtSend "Send to walkthrough..." width:300'
HANDLER_LINE = '    on wtSend pressed do __PX___wtSend()'
FAP_LINE = '        button fap "Apply furniture heights" width:300'
#: The functions SEND_BLOCK defines (each exactly once), without the prefix.
FUNCTIONS = ('wtProp', 'wtIntOf', 'wtInt', 'wtStr', 'wtNum', 'wtP3', 'wtMarkOf', 'wtPoint', 'wtNewKey', 'wtSetPoint',
             'wtMarkRun', 'wtMarkAll', 'wtIdent', 'wtOwner', 'wtGiveKey', 'wtRows', 'wtTimeText', 'wtFileName',
             'wtMaxVersion', 'wtScriptJson', 'wtPointJson', 'wtLevelsJson', 'wtSkippedJson', 'wtRowJson', 'wtSendTo',
             'wtSendRun', 'wtSend')


def check_identity(prefix: str, project: str, version: int, model_sha1: str, stamp: str) -> None:
    """The four values that go into MAXScript text: each must have its pattern (they are written inside quotes)."""
    if not isinstance(prefix, str) or not _PREFIX.fullmatch(prefix):
        raise ValueError(f'the 3ds Max prefix {prefix!r} is not letters and digits')
    if not isinstance(project, str) or not _PROJECT.fullmatch(project):
        raise ValueError(f'the project id {project!r} is not a project id')
    if isinstance(version, bool) or not isinstance(version, int) or version < 1:
        raise ValueError(f'the version {version!r} is not a whole number from 1')
    if not isinstance(model_sha1, str) or not _SHA1.fullmatch(model_sha1):
        raise ValueError(f'the model sha1 {model_sha1!r} is not 40 hex')
    if not isinstance(stamp, str) or not _STAMP.fullmatch(stamp):
        raise ValueError(f'the stamp {stamp!r} is not 12 hex')


def info_literal(project: str, version: int, model_sha1: str, stamp: str) -> str:
    """`#("<project>", <version>, "<model sha1>", "<stamp>")`: the download's identity, constant for the version."""
    return f'#("{project}", {version}, "{model_sha1}", "{stamp}")'


def block_lines(prefix: str, project: str, version: int, model_sha1: str, stamp: str) -> list[str]:
    """The lines of addition 1 (no line ends), for this prefix and identity."""
    check_identity(prefix, project, version, model_sha1, stamp)
    text = SEND_BLOCK.replace('__WTINFO__', info_literal(project, version, model_sha1, stamp)).replace('__PX__', prefix)
    return text.split('\n')


def prefix_of(script: bytes) -> str | None:
    """The prefix of the script's `fn <PX>_furnAll =` line, or None when it has none (a script without furniture)."""
    found = re.findall(rb'^fn ([A-Za-z][A-Za-z0-9]*)_furnAll =\r?$', script, re.M)
    return found[0].decode('ascii') if len(found) == 1 else None


def _one(lines: list[str], line: str, what: str) -> int:
    at = [i for i, x in enumerate(lines) if x == line]
    if len(at) != 1:
        raise ScriptMismatch(f'{what}: the line {line.strip()!r} is there {len(at)} times, not once')
    return at[0]


def add_send(script: bytes, prefix: str, project: str, version: int, model_sha1: str, stamp: str) -> bytes:
    """The stored script with the Send additions (B): every stored line kept, in order; ASCII; CRLF. ScriptMismatch when
    an anchor is not there exactly once, the script is not ASCII with CRLF line ends, or it has the additions already;
    ValueError for an identity value without its pattern."""
    block = block_lines(prefix, project, version, model_sha1, stamp)
    try:
        text = script.decode('ascii')
    except UnicodeDecodeError as exc:
        raise ScriptMismatch('the script is not plain ASCII') from exc
    if not text.endswith('\r\n'):
        raise ScriptMismatch('the script does not end with CRLF')
    lines = text[:-2].split('\r\n')
    if any('\r' in x or '\n' in x for x in lines):
        raise ScriptMismatch('the script has a line end that is not CRLF')
    if any(x.startswith(f'fn {prefix}_wtSend') or x.startswith(f'global {prefix}_wtInfo') for x in lines):
        raise ScriptMismatch('the script has the Send additions already')
    fn_at = _one(lines, f'fn {prefix}_furnAll =', 'furniture')
    if fn_at + 1 >= len(lines) or lines[fn_at + 1] != '(':
        raise ScriptMismatch(f'the line after fn {prefix}_furnAll = is not (')
    close_at = next((i for i in range(fn_at + 2, len(lines)) if lines[i] == ')'), None)
    if close_at is None:
        raise ScriptMismatch(f'fn {prefix}_furnAll has no closing )')
    fap_at = _one(lines, FAP_LINE, 'window')
    dialog_at = _one(lines, f'createDialog {prefix}_UI', 'window')
    if dialog_at < 1 or lines[dialog_at - 1] != ')':
        raise ScriptMismatch(f'the line before createDialog {prefix}_UI is not the rollout\'s closing )')
    if not fn_at < close_at < fap_at < dialog_at - 1:
        raise ScriptMismatch('the furniture function and the window are not in the order of the template')
    mark = MARK_LINE.replace('__PX__', prefix)
    button = BUTTON_LINE
    handler = HANDLER_LINE.replace('__PX__', prefix)
    out = (lines[:fn_at] + block + lines[fn_at:close_at] + [mark] + lines[close_at:fap_at + 1] + [button]
           + lines[fap_at + 1:dialog_at - 1] + [handler] + lines[dialog_at - 1:])
    result = '\r\n'.join(out) + '\r\n'
    if any(ord(ch) > 127 for ch in result):                       # the block is ASCII; the identity values are checked
        raise ScriptMismatch('the script with the additions is not plain ASCII')
    return result.encode('ascii')


def added_lines(prefix: str, project: str, version: int, model_sha1: str, stamp: str) -> list[str]:
    """Every line add_send inserts, in order (the test's "stored lines kept, plus the known additions")."""
    return (block_lines(prefix, project, version, model_sha1, stamp) + [MARK_LINE.replace('__PX__', prefix), BUTTON_LINE,
                                                                     HANDLER_LINE.replace('__PX__', prefix)])
