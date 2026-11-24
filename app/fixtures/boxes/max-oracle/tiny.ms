-- TINY OFFICE / built by the walkthrough app from "tiny.dwg", 24 Nov 2026
-- Same model as the version in the walkthrough app (model data a44831d5f42c). Floor levels +0.00 / +3.70 m, wall heights 3.00 / 3.00 m.
-- The drawings were converted with LibreDWG 0.14; drawing units mm.
-- Placed at the drawing's own coordinates in metres (to line up with the drawings imported in metres), or centred on
-- the origin if you untick that box in the script's window.
-- Every part stays LIVE (no Editable Poly): an editable spline outline + an Extrude modifier (output: Mesh) + Smooth.
--   * Change a height: the Extrude amount on that object, or "Update levels and heights" in this script's window.
--   * Change an outline: select the spline level under the modifiers and move vertices.
--   * Editable Mesh: tick "Collapse to Editable Mesh" before Build, or press "Collapse all now" later.
-- Each object's pivot is at the middle of its own outline, on its base. Layers per level and kind (TO_L1_Walls ...).
-- "Update levels and heights" sets the tops of the no part to their level's wall height and keeps
-- nothing else at their own heights (only parts marked to follow the wall height change).
-- Each part is checked as it is built (closed solid, height, position). A part that fails is kept on layer
-- TO_Check_Failed and listed in the MAXScript Listener; the rest is still built.
-- Build sets System Units to metres. Nothing in an existing scene is changed: run it in a NEW EMPTY scene.
global TO_UI
global TO_nodes = #()
global TO_failed = #()
global TO_levels = #(0.00,3.70)
global TO_heights = #(3.00,3.00)
global TO_floorNames = #("L1","L2")
global TO_collapse = false
global TO_shift = [0.0, 0.0]
global TO_mats
-- Furniture boxes: one coloured placeholder box per furniture piece (colour = kind), on layers TO_<level>_Furn_<Kind>. Type
-- each kind's height in mm in the window, before the build or later with "Apply furniture heights" (boxes on a table, counter or
-- cabinet follow its height). A box is a live Box, never an Editable Poly, and carries the piece's family, block and DWG layer
-- as user properties, so the 3D team can swap it for their own model by family name. A property with nothing to say (no support,
-- no block, no handle) holds the word none, never empty text: 3ds Max does not say what getUserProp returns for empty text.
-- Each box is checked as it is built: base z, top z and its four corners carried through its transform, and the node's min and
-- max in the plan only for an unrotated box (Autodesk does not say what they are for a turned node). A box that fails goes on
-- layer TO_Check_Failed and is listed in the Listener; the rest is still built.
-- "Furniture boxes only" adds just the boxes to a scene already built from this model. Below: the kinds in the model's order,
-- heights and bases in metres.
global TO_furnWant = true
global TO_furnAddOnly = false
global TO_furnFloors = #("L1","L2")
global TO_furnKeys = #("computer","phone","plant","seat","sofa","table","cabinet")
global TO_furnLayers = #("Computer","Phone","Plant","Seat","Sofa","Table","Cabinet")
global TO_furnBases = #(0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000)
global TO_furnHeights = #(0.4500,0.1500,0.6000,0.4500,0.8000,0.7500,0.9000)
global TO_furnLevels = #()
global TO_furnMats = #()

fn TO_layer n =
(
    local ly = LayerManager.getLayerFromName n
    if ly == undefined do ly = LayerManager.newLayerFromName n
    ly
)
fn TO_mat key =
(
    local m = undefined
    for x in TO_mats where x.name == ("TO " + key) do m = x
    m
)
fn TO_makeMaterials =
(
    TO_mats = #()
    append TO_mats (standardMaterial name:"TO Wall" diffuse:(color 227 221 211))
    append TO_mats (standardMaterial name:"TO Glass" diffuse:(color 170 200 214) opacity:30 specularLevel:60 glossiness:60)
    append TO_mats (standardMaterial name:"TO Rail" diffuse:(color 119 114 124))
    append TO_mats (standardMaterial name:"TO Single" diffuse:(color 224 164 88))
    append TO_mats (standardMaterial name:"TO Slab" diffuse:(color 212 216 210))
    append TO_mats (standardMaterial name:"TO Frame" diffuse:(color 93 107 116))
    append TO_mats (standardMaterial name:"TO Step" diffuse:(color 185 199 180))
)
fn TO_num v = ((v as string) as float)
-- The outline's knots are relative to c, the middle of the outline; the node is then moved to c, so that is its pivot.
fn TO_shape nm loops =
(
    local o = splineShape name:nm
    for j = 1 to loops.count do
    (
        addNewSpline o
        for p in loops[j] do addKnot o j #corner #line [p.x, p.y, 0]
        close o j
    )
    updateShape o
    o
)
fn TO_extrudeOf o =
(
    local ex = undefined
    for md in o.modifiers where classOf md == Extrude do ex = md
    ex
)
-- kind: #wall #column #lintel #sill #parapet #glass #mullion #railing #single #step #slab; z0/z1 in metres above the
-- level of floor fi (a step of a flight going down from a level starts below it);
-- follow = the top follows that level's wall height. c = pivot, mn/mx = outline extents (DWG coordinates).
fn TO_part kind nm loops z0 z1 follow fi c mn mx =
(
    local info = case kind of
    (
        #wall: #("Walls", "Wall")
        #column: #("Columns", "Wall")
        #lintel: #("Lintels", "Wall")
        #sill: #("Sills", "Wall")
        #parapet: #("Parapets", "Wall")
        #glass: #("Glass", "Glass")
        #mullion: #("GlassFrames", "Frame")
        #railing: #("Railings", "Rail")
        #single: #("SingleLines", "Single")
        #step: #("Steps", "Step")
        #slab: #("Slab", "Slab")
    )
    local lvl = TO_levels[fi]
    local top = if follow then TO_heights[fi] else z1
    local zb = lvl + z0
    local ht = top - z0
    local o = TO_shape nm loops
    o.pos = [c.x - TO_shift.x, c.y - TO_shift.y, zb]
    addModifier o (Extrude amount:ht segs:1 capStart:true capEnd:true output:1 smooth:false)
    addModifier o (Smooth autoSmooth:true threshold:25.0)
    local mt = TO_mat info[2]
    o.material = mt
    o.wirecolor = mt.diffuse
    setUserProp o "TO_kind" (kind as string)
    setUserProp o "TO_floor" fi
    setUserProp o "TO_base" z0
    setUserProp o "TO_follow" follow
    -- the checks run on the evaluated mesh (what the modifiers produce)
    local m = snapshotAsMesh o
    local why = ""
    local tol = 0.002
    if m.numfaces < 3 then why = "no faces"
    else if (meshop.getOpenEdges m).numberSet != 0 then why = "open edges (not a closed solid)"
    else if abs(o.min.z - zb) > tol or abs(o.max.z - (zb + ht)) > tol then why = "height"
    else if abs(o.min.x - (mn.x - TO_shift.x)) > tol or abs(o.min.y - (mn.y - TO_shift.y)) > tol or abs(o.max.x - (mx.x - TO_shift.x)) > tol or abs(o.max.y - (mx.y - TO_shift.y)) > tol then why = "position"
    m = undefined
    if why == "" then
    (
        (TO_layer ("TO_" + TO_floorNames[fi] + "_" + info[1])).addNode o
        setUserProp o "TO_check" "ok"
    )
    else
    (
        (TO_layer "TO_Check_Failed").addNode o
        setUserProp o "TO_check" why
        append TO_failed (nm + ": " + why)
    )
    if TO_collapse do convertToMesh o
    append TO_nodes o
    o
)
-- Stair lines: one shape of open two-knot splines per level and kind, knots relative to c (its pivot).
fn TO_lines nm segs fi c lay =
(
    local o = splineShape name:nm
    for k = 1 to segs.count do
    (
        addNewSpline o
        addKnot o k #corner #line [segs[k][1].x, segs[k][1].y, 0]
        addKnot o k #corner #line [segs[k][2].x, segs[k][2].y, 0]
    )
    updateShape o
    o.pos = [c.x - TO_shift.x, c.y - TO_shift.y, TO_levels[fi]]
    o.wirecolor = if lay == "Stairs" then (color 46 139 71) else (color 160 210 170)
    setUserProp o "TO_floor" fi
    setUserProp o "TO_base" 0.0
    (TO_layer ("TO_" + TO_floorNames[fi] + "_" + lay)).addNode o
    append TO_nodes o
    o
)
fn TO_room nm p fi =
(
    local t = text text:nm size:0.3 pos:[p.x - TO_shift.x, p.y - TO_shift.y, TO_levels[fi] + 0.02]
    t.name = "TO_Room_" + TO_floorNames[fi] + "_" + nm
    t.wirecolor = color 30 60 110
    setUserProp t "TO_floor" fi
    setUserProp t "TO_base" 0.02
    (TO_layer ("TO_" + TO_floorNames[fi] + "_RoomNames")).addNode t
    append TO_nodes t
    t
)
-- After the build: move every part to its level and set every live part whose top follows the wall height to its
-- level's new wall height.
fn TO_updateLevels newLevels newHeights =
(
    local n = 0
    local skipped = 0
    for o in objects where (getUserProp o "TO_floor") != undefined do
    (
        local fi = (TO_num (getUserProp o "TO_floor")) as integer
        local base = TO_num (getUserProp o "TO_base")
        o.pos.z = newLevels[fi] + base
        if ((getUserProp o "TO_follow") as string) == "true" do
        (
            local ex = TO_extrudeOf o
            if ex == undefined then skipped += 1
            else ( ex.amount = newHeights[fi] - base; n += 1 )
        )
    )
    TO_levels = newLevels
    TO_heights = newHeights
    #(n, skipped)
)
fn TO_collapseAll =
(
    local n = 0
    for o in objects where (getUserProp o "TO_kind") != undefined and o.modifiers.count > 0 do ( convertToMesh o; n += 1 )
    n
)
-- Furniture boxes: one coloured Box per piece, a placeholder the 3D team swaps for their own model by family name.
-- A box is a live Box (width along its own long axis, length across it, height), never an Editable Poly or Mesh and never
-- collapsed: "Collapse all now" only takes objects that carry TO_kind and a modifier, and a box has neither. Every box
-- carries TO_floor and TO_base (its bottom, in metres above its level) and TO_follow = false, so "Update levels
-- and heights" moves it with its level and leaves its height alone.
fn TO_furnNum v = ((v as string) as float)
fn TO_furnMakeMaterials =
(
    TO_furnMats = #()
    append TO_furnMats (standardMaterial name:"TO Furn computer" diffuse:(color 123 63 181))
    append TO_furnMats (standardMaterial name:"TO Furn phone" diffuse:(color 209 48 106))
    append TO_furnMats (standardMaterial name:"TO Furn plant" diffuse:(color 46 158 79))
    append TO_furnMats (standardMaterial name:"TO Furn seat" diffuse:(color 224 123 0))
    append TO_furnMats (standardMaterial name:"TO Furn sofa" diffuse:(color 255 179 71))
    append TO_furnMats (standardMaterial name:"TO Furn table" diffuse:(color 138 90 43))
    append TO_furnMats (standardMaterial name:"TO Furn cabinet" diffuse:(color 47 127 193))
)
-- The floor levels the build was started with (a copy: nothing is shared with the script's own array).
fn TO_furnSetLevels =
(
    TO_furnLevels = #()
    for z in (TO_levels) do append TO_furnLevels z
)
-- Where a box stands, in metres above its level: on its kind's base, or on top of the kind of support it was drawn on
-- (ki = its kind, oki = the kind of its support, 0 for none). A support never stands on anything.
fn TO_furnZ0 ki oki =
(
    local z0 = TO_furnBases[ki]
    if oki > 0 do z0 = TO_furnBases[oki] + TO_furnHeights[oki]
    z0
)
-- kind = the kind, nm = the object's name, fi = the floor's index, pid = the piece's id, supId and supKind = its support's id
-- and kind ("none" for none), c = the box's centre and cs = its four corners (DWG coordinates), w d = its size along its own
-- long and short axis, ca sa = cos and sin of the angle from +x to the long axis, fam blk lay hnd = family, block, DWG layer,
-- handle ("none" for nothing). The box gets an explicit matrix: its X, Y and Z axes in the world, then its pivot (the middle of
-- its base).
fn TO_furnBox kind nm fi pid supId supKind c w d ca sa cs fam blk lay hnd =
(
    local ki = findItem TO_furnKeys kind
    local z0 = TO_furnZ0 ki (findItem TO_furnKeys supKind)
    local ht = TO_furnHeights[ki]
    local zb = TO_furnLevels[fi] + z0
    local o = box name:nm width:w length:d height:ht
    o.transform = (matrix3 [ca, sa, 0.0] [(0.0 - sa), ca, 0.0] [0.0, 0.0, 1.0] [c.x - TO_shift.x, c.y - TO_shift.y, zb])
    local mt = TO_furnMats[ki]
    o.material = mt
    o.wirecolor = mt.diffuse
    setUserProp o "TO_furn" "true"
    setUserProp o "TO_furnKind" kind
    setUserProp o "TO_furnId" pid
    setUserProp o "TO_furnOn" supId
    setUserProp o "TO_furnOnKind" supKind
    setUserProp o "TO_family" fam
    setUserProp o "TO_block" blk
    setUserProp o "TO_layer" lay
    setUserProp o "TO_handle" hnd
    setUserProp o "TO_floor" fi
    setUserProp o "TO_base" z0
    setUserProp o "TO_follow" false
    -- the checks: base and top z; the world bounding box, but only for an unrotated box (sin of its rotation below 0.00001 and cos
    -- positive: the node's min and max are then certainly the box's own extents; Autodesk does not say what they are for a node that
    -- is turned, a quarter turn included, and a box built right must not go on the failed layer for that); and the four corners
    -- (the box's own corner points carried to the world by its transform) against the corners the generator worked out from the
    -- model, which proves its position, size and rotation for every box
    local why = ""
    local tol = 0.002
    local unrotated = abs(sa) < 0.00001 and ca > 0.0
    local mnx = cs[1].x
    local mxx = cs[1].x
    local mny = cs[1].y
    local mxy = cs[1].y
    for p in cs do
    (
        if p.x < mnx do mnx = p.x
        if p.x > mxx do mxx = p.x
        if p.y < mny do mny = p.y
        if p.y > mxy do mxy = p.y
    )
    if abs(o.min.z - zb) > tol then why = "base z"
    else if abs(o.max.z - (zb + ht)) > tol then why = "top z"
    else if unrotated and (abs(o.min.x - (mnx - TO_shift.x)) > tol or abs(o.min.y - (mny - TO_shift.y)) > tol or abs(o.max.x - (mxx - TO_shift.x)) > tol or abs(o.max.y - (mxy - TO_shift.y)) > tol) then why = "bounding box"
    else
    (
        local hw = o.width / 2.0
        local hd = o.length / 2.0
        local lc = #([(0.0 - hw), (0.0 - hd), 0.0], [hw, (0.0 - hd), 0.0], [hw, hd, 0.0], [(0.0 - hw), hd, 0.0])
        for k = 1 to 4 do
        (
            local q = lc[k] * o.transform
            if why == "" and (abs(q.x - (cs[k].x - TO_shift.x)) > tol or abs(q.y - (cs[k].y - TO_shift.y)) > tol) then why = "corner " + (k as string)
        )
    )
    if why == "" then
    (
        (TO_layer ("TO_" + TO_furnFloors[fi] + "_Furn_" + TO_furnLayers[ki])).addNode o
        setUserProp o "TO_check" "ok"
    )
    else
    (
        (TO_layer "TO_Check_Failed").addNode o
        setUserProp o "TO_check" why
        append TO_failed (nm + ": " + why)
    )
    append TO_nodes o
    o
)
-- Every piece of the model, in the model's order.
fn TO_furnAll =
(
    TO_furnBox "computer" "TO_L1_Furn_computer_001_Monitor 24" 1 "L1-computer-001" "L1-table-001" "table" [12.2000,(-3.9000)] 0.5000 0.2000 1.000000000 0.000000000 #([11.9500,(-4.0000)],[12.4500,(-4.0000)],[12.4500,(-3.8000)],[11.9500,(-3.8000)]) "Monitor 24" "MON24" "A-FURN" "1A1"
    TO_furnBox "computer" "TO_L1_Furn_computer_002_Monitor 24" 1 "L1-computer-002" "L1-table-002" "table" [16.0000,(-3.8000)] 0.5000 0.2000 0.000000000 1.000000000 #([16.1000,(-4.0500)],[16.1000,(-3.5500)],[15.9000,(-3.5500)],[15.9000,(-4.0500)]) "Monitor 24" "MON24" "A-FURN" "1A2"
    TO_furnBox "plant" "TO_L1_Furn_plant_001_Potted plant" 1 "L1-plant-001" "none" "none" [14.0000,(-2.0000)] 0.4000 0.4000 1.000000000 0.000000000 #([13.8000,(-2.2000)],[14.2000,(-2.2000)],[14.2000,(-1.8000)],[13.8000,(-1.8000)]) "Potted plant" "PLANT" "A-PLNT" "1A3"
    TO_furnBox "seat" "TO_L1_Furn_seat_001_Task chair" 1 "L1-seat-001" "none" "none" [12.0000,(-4.8000)] 0.6000 0.5000 1.000000000 0.000000000 #([11.7000,(-5.0500)],[12.3000,(-5.0500)],[12.3000,(-4.5500)],[11.7000,(-4.5500)]) "Task chair" "CHAIR" "A-FURN" "1A4"
    TO_furnBox "seat" "TO_L1_Furn_seat_002_Task chair" 1 "L1-seat-002" "none" "none" [16.0000,(-4.8000)] 0.6000 0.5000 1.000000000 0.000000000 #([15.7000,(-5.0500)],[16.3000,(-5.0500)],[16.3000,(-4.5500)],[15.7000,(-4.5500)]) "Task chair" "CHAIR" "A-FURN" "1A5"
    TO_furnBox "table" "TO_L1_Furn_table_001_Desk 1600" 1 "L1-table-001" "none" "none" [12.0000,(-4.0000)] 1.6000 0.8000 1.000000000 0.000000000 #([11.2000,(-4.4000)],[12.8000,(-4.4000)],[12.8000,(-3.6000)],[11.2000,(-3.6000)]) "Desk 1600" "DESK16" "A-FURN" "1A6"
    TO_furnBox "table" "TO_L1_Furn_table_002_Desk 1200" 1 "L1-table-002" "none" "none" [16.0000,(-4.0000)] 1.2000 0.6000 0.000000000 1.000000000 #([16.3000,(-4.6000)],[16.3000,(-3.4000)],[15.7000,(-3.4000)],[15.7000,(-4.6000)]) "Desk 1200" "DESK12" "A-FURN" "1A7"
    TO_furnBox "phone" "TO_L2_Furn_phone_001_Phone" 2 "L2-phone-001" "L2-cabinet-001" "cabinet" [11.5000,(-0.9000)] 0.2000 0.1500 1.000000000 0.000000000 #([11.4000,(-0.9750)],[11.6000,(-0.9750)],[11.6000,(-0.8250)],[11.4000,(-0.8250)]) "Phone" "PHONE" "A-EQPM" "2B1"
    TO_furnBox "sofa" "TO_L2_Furn_sofa_001_Sofa, 3 seat" 2 "L2-sofa-001" "none" "none" [15.0000,0.0000] 2.0000 0.9000 1.000000000 0.000000000 #([14.0000,(-0.4500)],[16.0000,(-0.4500)],[16.0000,0.4500],[14.0000,0.4500]) "Sofa, 3 seat" "SOFA3" "A-FURN" "2B2"
    TO_furnBox "cabinet" "TO_L2_Furn_cabinet_001_Credenza" 2 "L2-cabinet-001" "none" "none" [11.0000,(-1.0000)] 2.0000 0.6000 1.000000000 0.000000000 #([10.0000,(-1.3000)],[12.0000,(-1.3000)],[12.0000,(-0.7000)],[10.0000,(-0.7000)]) "Credenza" "CRED" "A-CASE" "2B3"
)
-- The build's furniture step: materials, levels, every box.
fn TO_furnRun =
(
    TO_furnMakeMaterials()
    TO_furnSetLevels()
    TO_furnAll()
)
-- For every floor, its level as the scene has it: the most common value (to the millimetre) of z minus TO_base over the
-- objects that carry TO_floor and TO_base. Sets TO_furnLevels for the floors it finds and returns how many.
fn TO_furnSceneLevels =
(
    local fis = #()
    local mms = #()
    local cnt = #()
    for o in objects where (getUserProp o "TO_floor") != undefined and (getUserProp o "TO_base") != undefined do
    (
        local fi = (TO_furnNum (getUserProp o "TO_floor")) as integer
        local mmv = (floor ((o.pos.z - (TO_furnNum (getUserProp o "TO_base"))) * 1000.0 + 0.5)) as integer
        local k = 0
        for j = 1 to fis.count where fis[j] == fi and mms[j] == mmv do k = j
        if k == 0 then ( append fis fi; append mms mmv; append cnt 1 )
        else cnt[k] += 1
    )
    local found = 0
    for f = 1 to TO_furnFloors.count do
    (
        local best = 0
        for j = 1 to fis.count where fis[j] == f and cnt[j] > best do
        (
            best = cnt[j]
            TO_furnLevels[f] = mms[j] / 1000.0
        )
        if best > 0 do found += 1
    )
    found
)
-- "Furniture boxes only": adds the boxes to a scene already built from this model and changes nothing else. It refuses, and
-- changes nothing, when boxes are there already or System Units are not metres. The placement shift comes from the hidden
-- datum TO_ORIGIN_DWG (shift = minus its x, y) and each level from the objects that carry TO_floor and TO_base;
-- what it cannot find it takes from the window (the tick box and the level spinners), and says so. It reports in message boxes
-- of its own (the Build button's message is written for parts), so TO_build returns false after it.
fn TO_furnAdd =
(
    if TO_furnWant == false then
    (
        messageBox "Tick Build furniture boxes as well. Nothing in this scene has been changed." title:"Tiny_Office"
        return false
    )
    if abs(units.systemScale - 1.0) > 0.0001 or units.systemType != #meters then
    (
        messageBox "This scene's System Units are not metres, so the boxes would come out the wrong size. Nothing in this scene has been changed." title:"Tiny_Office"
        return false
    )
    local existing = 0
    for o in objects where (getUserProp o "TO_furn") != undefined or (matchPattern o.layer.name pattern:"TO_*_Furn_*") do existing += 1
    if existing > 0 then
    (
        messageBox ("This scene already has furniture boxes (" + (existing as string) + " objects). Nothing in this scene has been changed.") title:"Tiny_Office"
        return false
    )
    local t0 = timeStamp()
    local notes = ""
    local datum = undefined
    for o in objects where o.name == "TO_ORIGIN_DWG" do datum = o
    if datum == undefined then notes += "The origin datum TO_ORIGIN_DWG was not found, so the boxes are placed by the tick box At the drawing's own coordinates. "
    else TO_shift = [0.0 - datum.pos.x, 0.0 - datum.pos.y]
    TO_nodes = #()
    TO_failed = #()
    TO_furnMakeMaterials()
    TO_furnSetLevels()
    local found = TO_furnSceneLevels()
    if found < TO_furnFloors.count then notes += "The level of " + ((TO_furnFloors.count - found) as string) + " floor(s) was not found in the scene, so the level spinners are used for it. "
    TO_furnAll()
    format "TO FURNITURE BOXES ADDED: % boxes in % s, % failed checks\n" TO_nodes.count ((timeStamp() - t0) / 1000.0) TO_failed.count
    for f in TO_failed do format "  check failed: %\n" f
    if notes != "" do messageBox notes title:"Tiny_Office"
    if TO_failed.count == 0 then messageBox ("Added " + (TO_nodes.count as string) + " furniture boxes. Every box passed its height and position checks. Nothing else in this scene was changed. Save As to keep your .max file.") title:"Tiny_Office"
    else messageBox ((TO_failed.count as string) + " of the " + (TO_nodes.count as string) + " furniture boxes failed a check and are on layer TO_Check_Failed (listed in the MAXScript Listener). The others were added and passed. Nothing else in this scene was changed.") title:"Tiny_Office"
    true
)
-- After the build: every box takes the height of its kind (TO_furnHeights, read from the window) and stands on its kind's
-- base, or on top of the kind of support it was drawn on (the support's kind is none, or undefined, or empty: no support). A box
-- keeps the level it is on (its z minus its TO_base), so levels moved by "Update levels and heights" stay. A box that is not
-- a Box any more, or of an unknown kind, is left alone.
fn TO_furnApply =
(
    local n = 0
    local skipped = 0
    for o in objects where (getUserProp o "TO_furn") != undefined do
    (
        local ki = findItem TO_furnKeys ((getUserProp o "TO_furnKind") as string)
        if (classOf o) != Box or ki == 0 then skipped += 1
        else
        (
            local z0 = TO_furnZ0 ki (findItem TO_furnKeys ((getUserProp o "TO_furnOnKind") as string))
            o.pos.z = o.pos.z - (TO_furnNum (getUserProp o "TO_base")) + z0
            o.height = TO_furnHeights[ki]
            setUserProp o "TO_base" z0
            n += 1
        )
    )
    #(n, skipped)
)
fn TO_build =
(
    if TO_furnAddOnly then
    (
        -- "Furniture boxes only" has said what it did, or why it did nothing, in its own message: false = nothing more to report
        TO_furnAdd()
        return false
    )
    if objects.count > 0 then
    (
        messageBox "Open a NEW EMPTY scene first. Nothing in this scene has been changed." title:"Tiny_Office"
        return false
    )
    units.systemType = #meters
    units.systemScale = 1.0
    units.displayType = #metric
    units.metricType = #meters
    TO_nodes = #()
    TO_failed = #()
    TO_makeMaterials()
    local t0 = timeStamp()

    if TO_furnWant do TO_furnRun()
    local origin = point name:"TO_ORIGIN_DWG" size:1.0 pos:[0.0 - TO_shift.x, 0.0 - TO_shift.y, 0.0]
    origin.isHidden = true
    origin.ignoreExtents = true
    (TO_layer "TO_Datums").addNode origin
    setUserProp origin "Source" "tiny.dwg, converted with LibreDWG 0.14; drawing units mm, model in metres"
    setUserProp origin "Levels" ("floor levels " + (TO_levels as string) + " m, wall heights " + (TO_heights as string) + " m")
    setUserProp origin "Built" "by the walkthrough app, 24 Nov 2026 (model data a44831d5f42c)"
    viewport.setType #view_iso_user
    select TO_nodes
    max zoomext sel all
    clearSelection()
    redrawViews()
    format "TO BUILD COMPLETE: % objects in % s, % failed checks\n" TO_nodes.count ((timeStamp() - t0) / 1000.0) TO_failed.count
    for f in TO_failed do format "  check failed: %\n" f
    true
)
try (destroyDialog TO_UI) catch ()
rollout TO_UI "Tiny_Office" width:340
(
    label info "Open a new empty scene before Build." align:#left
    label units1 "Build sets System Units to metres." align:#left
    checkbox dwg "At the drawing's own coordinates" checked:true tooltip:"Untick to centre the model on the origin"
    spinner lv1 "Level 1 floor level (m):" range:[-50, 500, 0.00] type:#float fieldwidth:60
    spinner ht1 "Level 1 wall height (m):" range:[2.2, 15, 3.00] type:#float fieldwidth:60
    spinner lv2 "Level 2 floor level (m):" range:[-50, 500, 3.70] type:#float fieldwidth:60
    spinner ht2 "Level 2 wall height (m):" range:[2.2, 15, 3.00] type:#float fieldwidth:60
    group "Furniture boxes (heights in mm)"
    (
        checkbox fb "Build furniture boxes" checked:true
        checkbox fo "Furniture boxes only" checked:false tooltip:"Add only the boxes to the scene already built from this model: no structure, and the empty-scene check is skipped"
        label fol "(add to the scene already built from this model)" align:#left
        spinner fh1 "Computer:" across:2 range:[10, 5000, 450] type:#integer fieldwidth:40
        spinner fh2 "Telephone:" range:[10, 5000, 150] type:#integer fieldwidth:40
        spinner fh3 "Plant:" across:2 range:[10, 5000, 600] type:#integer fieldwidth:40
        spinner fh4 "Chair / stool:" range:[10, 5000, 450] type:#integer fieldwidth:40
        spinner fh5 "Sofa / armchair:" across:2 range:[10, 5000, 800] type:#integer fieldwidth:40
        spinner fh6 "Table / desk:" range:[10, 5000, 750] type:#integer fieldwidth:40
        spinner fh7 "Cabinet:" range:[10, 5000, 900] type:#integer fieldwidth:40
    )
    checkbox cm "Collapse to Editable Mesh (no live modifiers)" checked:false
    button build "BUILD THE MODEL" width:310 height:32
    label note1 "Parts stay live: spline + Extrude (mesh) + Smooth." align:#left
    group "After the build"
    (
        button upd "Update levels and heights" width:300
        button col "Collapse all now (Editable Mesh)" width:300
        button fap "Apply furniture heights" width:300
    )
    on build pressed do
    (
        TO_levels = #(lv1.value,lv2.value)
        TO_heights = #(ht1.value,ht2.value)
        TO_collapse = cm.checked
        TO_shift = if dwg.checked then [0.0, 0.0] else [10.0000, (-5.0000)]
        TO_furnHeights = #((fh1.value / 1000.0),(fh2.value / 1000.0),(fh3.value / 1000.0),(fh4.value / 1000.0),(fh5.value / 1000.0),(fh6.value / 1000.0),(fh7.value / 1000.0))
        TO_furnWant = fb.checked
        TO_furnAddOnly = fo.checked
        try
        (
            if TO_build() do
            (
                if TO_failed.count == 0 then messageBox ("Built " + (TO_nodes.count as string) + " objects. Every part passed the closed-solid, height and position checks. Save As to keep your .max file.") title:"Tiny_Office"
                else messageBox ((TO_failed.count as string) + " part(s) failed a check and are on layer TO_Check_Failed (listed in the MAXScript Listener). Everything else was built.") title:"Tiny_Office"
            )
        )
        catch (messageBox (getCurrentException()) title:"Build stopped")
    )
    on upd pressed do
    (
        local r = TO_updateLevels #(lv1.value,lv2.value) #(ht1.value,ht2.value)
        messageBox ("Every part moved to its level; " + (r[1] as string) + " parts set to their level's wall height." + (if r[2] > 0 then ("\n" + (r[2] as string) + " were collapsed already and kept their height.") else "")) title:"Tiny_Office"
    )
    on col pressed do
    (
        local n = TO_collapseAll()
        messageBox ((n as string) + " parts collapsed to Editable Mesh.") title:"Tiny_Office"
    )
    on fap pressed do
    (
        TO_furnHeights = #((fh1.value / 1000.0),(fh2.value / 1000.0),(fh3.value / 1000.0),(fh4.value / 1000.0),(fh5.value / 1000.0),(fh6.value / 1000.0),(fh7.value / 1000.0))
        local r = TO_furnApply()
        messageBox ((r[1] as string) + " furniture boxes set to the heights in the window and stood on their floor or support." + (if r[2] > 0 then ("\n" + (r[2] as string) + " were left alone (not a Box any more, or a kind this script does not know).") else "")) title:"Tiny_Office"
    )
)
createDialog TO_UI
