-- TEST2 / built by the walkthrough app from "Pres-3.dwg", 24 Nov 2026
-- Same model as the version in the walkthrough app (model data ea05083aa3bb). Floor levels +0.00 m, wall heights 3.00 m.
-- The drawings were converted with LibreDWG 0.14; drawing units mm.
-- Placed at the drawing's own coordinates in metres (to line up with the drawings imported in metres), or centred on
-- the origin if you untick that box in the script's window.
-- Every part stays LIVE (no Editable Poly): an editable spline outline + an Extrude modifier (output: Mesh) + Smooth.
--   * Change a height: the Extrude amount on that object, or "Update levels and heights" in this script's window.
--   * Change an outline: select the spline level under the modifiers and move vertices.
--   * Editable Mesh: tick "Collapse to Editable Mesh" before Build, or press "Collapse all now" later.
-- Each object's pivot is at the middle of its own outline, on its base. Layers per level and kind (TX_L1_Walls ...).
-- "Update levels and heights" sets the tops of the walls, glass and lintels to their level's wall height and keeps
-- the single-line pieces, the slabs and the ceilings at their own heights (only parts marked to follow the wall height change).
-- Ceilings are on hidden layers TX_<level>_Ceilings: switch them on for interior views. A ceiling keeps its
-- height above its level when the levels change.
-- Each part is checked as it is built (closed solid, height, position). A part that fails is kept on layer
-- TX_Check_Failed and listed in the MAXScript Listener; the rest is still built.
-- Build sets System Units to metres. Nothing in an existing scene is changed: run it in a NEW EMPTY scene.
global TX_UI
global TX_nodes = #()
global TX_failed = #()
global TX_levels = #(0.00)
global TX_heights = #(3.00)
global TX_floorNames = #("L1")
global TX_collapse = false
global TX_shift = [0.0, 0.0]
global TX_mats
-- Furniture boxes: one coloured placeholder box per furniture piece (colour = kind), on layers TX_<level>_Furn_<Kind>. Type
-- each kind's height in mm in the window, before the build or later with "Apply furniture heights" (boxes on a table, counter or
-- cabinet follow its height). A box is a live Box, never an Editable Poly, and carries the piece's family, block and DWG layer
-- as user properties, so the 3D team can swap it for their own model by family name. A property with nothing to say (no support,
-- no block, no handle) holds the word none, never empty text: 3ds Max does not say what getUserProp returns for empty text.
-- Each box is checked as it is built: base z, top z and its four corners carried through its transform, and the node's min and
-- max in the plan only for an unrotated box (Autodesk does not say what they are for a turned node). A box that fails goes on
-- layer TX_Check_Failed and is listed in the Listener; the rest is still built.
-- "Furniture boxes only" adds just the boxes to a scene already built from this model. Below: the kinds in the model's order,
-- heights and bases in metres.
global TX_furnWant = true
global TX_furnAddOnly = false
global TX_furnFloors = #("L1")
global TX_furnKeys = #("tv","curtain","lamp","sanitary","appliance","bed","seat","sofa","table","coffee-table","cabinet","other")
global TX_furnLayers = #("Tv","Curtain","Lamp","Sanitary","Appliance","Bed","Seat","Sofa","Table","CoffeeTable","Cabinet","Other")
global TX_furnBases = #(0.9000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000,0.0000)
global TX_furnHeights = #(0.6000,2.4000,0.5000,0.8500,0.9000,0.5000,0.4500,0.8000,0.7500,0.4500,0.9000,0.7500)
global TX_furnLevels = #()
global TX_furnMats = #()

fn TX_layer n =
(
    local ly = LayerManager.getLayerFromName n
    if ly == undefined do ly = LayerManager.newLayerFromName n
    ly
)
fn TX_mat key =
(
    local m = undefined
    for x in TX_mats where x.name == ("TX " + key) do m = x
    m
)
fn TX_makeMaterials =
(
    TX_mats = #()
    append TX_mats (standardMaterial name:"TX Wall" diffuse:(color 227 221 211))
    append TX_mats (standardMaterial name:"TX Glass" diffuse:(color 170 200 214) opacity:30 specularLevel:60 glossiness:60)
    append TX_mats (standardMaterial name:"TX Rail" diffuse:(color 119 114 124))
    append TX_mats (standardMaterial name:"TX Single" diffuse:(color 224 164 88))
    append TX_mats (standardMaterial name:"TX Slab" diffuse:(color 212 216 210))
    append TX_mats (standardMaterial name:"TX Frame" diffuse:(color 93 107 116))
    append TX_mats (standardMaterial name:"TX Step" diffuse:(color 185 199 180))
    append TX_mats (standardMaterial name:"TX Ceiling" diffuse:(color 244 243 239))
)
fn TX_num v = ((v as string) as float)
-- The outline's knots are relative to c, the middle of the outline; the node is then moved to c, so that is its pivot.
fn TX_shape nm loops =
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
fn TX_extrudeOf o =
(
    local ex = undefined
    for md in o.modifiers where classOf md == Extrude do ex = md
    ex
)
-- kind: #wall #column #lintel #sill #parapet #glass #mullion #railing #single #step #slab; z0/z1 in metres above the
-- level of floor fi (a step of a flight going down from a level starts below it);
-- follow = the top follows that level's wall height. c = pivot, mn/mx = outline extents (DWG coordinates).
fn TX_part kind nm loops z0 z1 follow fi c mn mx =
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
        #ceiling: #("Ceilings", "Ceiling")
    )
    local lvl = TX_levels[fi]
    local top = if follow then TX_heights[fi] else z1
    local zb = lvl + z0
    local ht = top - z0
    local o = TX_shape nm loops
    o.pos = [c.x - TX_shift.x, c.y - TX_shift.y, zb]
    addModifier o (Extrude amount:ht segs:1 capStart:true capEnd:true output:1 smooth:false)
    addModifier o (Smooth autoSmooth:true threshold:25.0)
    local mt = TX_mat info[2]
    o.material = mt
    o.wirecolor = mt.diffuse
    setUserProp o "TX_kind" (kind as string)
    setUserProp o "TX_floor" fi
    setUserProp o "TX_base" z0
    setUserProp o "TX_follow" follow
    -- the checks run on the evaluated mesh (what the modifiers produce)
    local m = snapshotAsMesh o
    local why = ""
    local tol = 0.002
    if m.numfaces < 3 then why = "no faces"
    else if (meshop.getOpenEdges m).numberSet != 0 then why = "open edges (not a closed solid)"
    else if abs(o.min.z - zb) > tol or abs(o.max.z - (zb + ht)) > tol then why = "height"
    else if abs(o.min.x - (mn.x - TX_shift.x)) > tol or abs(o.min.y - (mn.y - TX_shift.y)) > tol or abs(o.max.x - (mx.x - TX_shift.x)) > tol or abs(o.max.y - (mx.y - TX_shift.y)) > tol then why = "position"
    m = undefined
    if why == "" then
    (
        (TX_layer ("TX_" + TX_floorNames[fi] + "_" + info[1])).addNode o
        setUserProp o "TX_check" "ok"
    )
    else
    (
        (TX_layer "TX_Check_Failed").addNode o
        setUserProp o "TX_check" why
        append TX_failed (nm + ": " + why)
    )
    if TX_collapse do convertToMesh o
    append TX_nodes o
    o
)
-- Stair lines: one shape of open two-knot splines per level and kind, knots relative to c (its pivot).
fn TX_lines nm segs fi c lay =
(
    local o = splineShape name:nm
    for k = 1 to segs.count do
    (
        addNewSpline o
        addKnot o k #corner #line [segs[k][1].x, segs[k][1].y, 0]
        addKnot o k #corner #line [segs[k][2].x, segs[k][2].y, 0]
    )
    updateShape o
    o.pos = [c.x - TX_shift.x, c.y - TX_shift.y, TX_levels[fi]]
    o.wirecolor = if lay == "Stairs" then (color 46 139 71) else (color 160 210 170)
    setUserProp o "TX_floor" fi
    setUserProp o "TX_base" 0.0
    (TX_layer ("TX_" + TX_floorNames[fi] + "_" + lay)).addNode o
    append TX_nodes o
    o
)
fn TX_room nm p fi =
(
    local t = text text:nm size:0.3 pos:[p.x - TX_shift.x, p.y - TX_shift.y, TX_levels[fi] + 0.02]
    t.name = "TX_Room_" + TX_floorNames[fi] + "_" + nm
    t.wirecolor = color 30 60 110
    setUserProp t "TX_floor" fi
    setUserProp t "TX_base" 0.02
    (TX_layer ("TX_" + TX_floorNames[fi] + "_RoomNames")).addNode t
    append TX_nodes t
    t
)
-- After the build: move every part to its level and set every live part whose top follows the wall height to its
-- level's new wall height.
fn TX_updateLevels newLevels newHeights =
(
    local n = 0
    local skipped = 0
    for o in objects where (getUserProp o "TX_floor") != undefined do
    (
        local fi = (TX_num (getUserProp o "TX_floor")) as integer
        local base = TX_num (getUserProp o "TX_base")
        o.pos.z = newLevels[fi] + base
        if ((getUserProp o "TX_follow") as string) == "true" do
        (
            local ex = TX_extrudeOf o
            if ex == undefined then skipped += 1
            else ( ex.amount = newHeights[fi] - base; n += 1 )
        )
    )
    TX_levels = newLevels
    TX_heights = newHeights
    #(n, skipped)
)
fn TX_collapseAll =
(
    local n = 0
    for o in objects where (getUserProp o "TX_kind") != undefined and o.modifiers.count > 0 do ( convertToMesh o; n += 1 )
    n
)
-- Furniture boxes: one coloured Box per piece, a placeholder the 3D team swaps for their own model by family name.
-- A box is a live Box (width along its own long axis, length across it, height), never an Editable Poly or Mesh and never
-- collapsed: "Collapse all now" only takes objects that carry TX_kind and a modifier, and a box has neither. Every box
-- carries TX_floor and TX_base (its bottom, in metres above its level) and TX_follow = false, so "Update levels
-- and heights" moves it with its level and leaves its height alone.
fn TX_furnNum v = ((v as string) as float)
fn TX_furnMakeMaterials =
(
    TX_furnMats = #()
    append TX_furnMats (standardMaterial name:"TX Furn tv" diffuse:(color 52 64 143))
    append TX_furnMats (standardMaterial name:"TX Furn curtain" diffuse:(color 201 160 220))
    append TX_furnMats (standardMaterial name:"TX Furn lamp" diffuse:(color 255 210 63))
    append TX_furnMats (standardMaterial name:"TX Furn sanitary" diffuse:(color 23 162 162))
    append TX_furnMats (standardMaterial name:"TX Furn appliance" diffuse:(color 184 134 11))
    append TX_furnMats (standardMaterial name:"TX Furn bed" diffuse:(color 227 119 194))
    append TX_furnMats (standardMaterial name:"TX Furn seat" diffuse:(color 224 123 0))
    append TX_furnMats (standardMaterial name:"TX Furn sofa" diffuse:(color 255 179 71))
    append TX_furnMats (standardMaterial name:"TX Furn table" diffuse:(color 138 90 43))
    append TX_furnMats (standardMaterial name:"TX Furn coffee-table" diffuse:(color 201 163 122))
    append TX_furnMats (standardMaterial name:"TX Furn cabinet" diffuse:(color 47 127 193))
    append TX_furnMats (standardMaterial name:"TX Furn other" diffuse:(color 107 107 107))
)
-- The floor levels the build was started with (a copy: nothing is shared with the script's own array).
fn TX_furnSetLevels =
(
    TX_furnLevels = #()
    for z in (TX_levels) do append TX_furnLevels z
)
-- Where a box stands, in metres above its level: on its kind's base, or on top of the kind of support it was drawn on
-- (ki = its kind, oki = the kind of its support, 0 for none). A support never stands on anything.
fn TX_furnZ0 ki oki =
(
    local z0 = TX_furnBases[ki]
    if oki > 0 do z0 = TX_furnBases[oki] + TX_furnHeights[oki]
    z0
)
-- kind = the kind, nm = the object's name, fi = the floor's index, pid = the piece's id, supId and supKind = its support's id
-- and kind ("none" for none), c = the box's centre and cs = its four corners (DWG coordinates), w d = its size along its own
-- long and short axis, ca sa = cos and sin of the angle from +x to the long axis, fam blk lay hnd = family, block, DWG layer,
-- handle ("none" for nothing). The box gets an explicit matrix: its X, Y and Z axes in the world, then its pivot (the middle of
-- its base).
fn TX_furnBox kind nm fi pid supId supKind c w d ca sa cs fam blk lay hnd =
(
    local ki = findItem TX_furnKeys kind
    local z0 = TX_furnZ0 ki (findItem TX_furnKeys supKind)
    local ht = TX_furnHeights[ki]
    local zb = TX_furnLevels[fi] + z0
    local o = box name:nm width:w length:d height:ht
    o.transform = (matrix3 [ca, sa, 0.0] [(0.0 - sa), ca, 0.0] [0.0, 0.0, 1.0] [c.x - TX_shift.x, c.y - TX_shift.y, zb])
    local mt = TX_furnMats[ki]
    o.material = mt
    o.wirecolor = mt.diffuse
    setUserProp o "TX_furn" "true"
    setUserProp o "TX_furnKind" kind
    setUserProp o "TX_furnId" pid
    setUserProp o "TX_furnOn" supId
    setUserProp o "TX_furnOnKind" supKind
    setUserProp o "TX_family" fam
    setUserProp o "TX_block" blk
    setUserProp o "TX_layer" lay
    setUserProp o "TX_handle" hnd
    setUserProp o "TX_floor" fi
    setUserProp o "TX_base" z0
    setUserProp o "TX_follow" false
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
    else if unrotated and (abs(o.min.x - (mnx - TX_shift.x)) > tol or abs(o.min.y - (mny - TX_shift.y)) > tol or abs(o.max.x - (mxx - TX_shift.x)) > tol or abs(o.max.y - (mxy - TX_shift.y)) > tol) then why = "bounding box"
    else
    (
        local hw = o.width / 2.0
        local hd = o.length / 2.0
        local lc = #([(0.0 - hw), (0.0 - hd), 0.0], [hw, (0.0 - hd), 0.0], [hw, hd, 0.0], [(0.0 - hw), hd, 0.0])
        for k = 1 to 4 do
        (
            local q = lc[k] * o.transform
            if why == "" and (abs(q.x - (cs[k].x - TX_shift.x)) > tol or abs(q.y - (cs[k].y - TX_shift.y)) > tol) then why = "corner " + (k as string)
        )
    )
    if why == "" then
    (
        (TX_layer ("TX_" + TX_furnFloors[fi] + "_Furn_" + TX_furnLayers[ki])).addNode o
        setUserProp o "TX_check" "ok"
    )
    else
    (
        (TX_layer "TX_Check_Failed").addNode o
        setUserProp o "TX_check" why
        append TX_failed (nm + ": " + why)
    )
    append TX_nodes o
    o
)
-- Every piece of the model, in the model's order.
fn TX_furnAll =
(
    TX_furnBox "tv" "TX_L1_Furn_tv_001_APPLIANCE_TV_WALL MOUNT WITH BRACKET - 6" 1 "L1-tv-001" "none" "none" [160.9840,(-109.5110)] 1.4500 0.0500 0.000000000 1.000000000 #([161.0090,(-110.2360)],[161.0090,(-108.7860)],[160.9590,(-108.7860)],[160.9590,(-110.2360)]) "APPLIANCE_TV_WALL MOUNT WITH BRACKET - 65_" "APPLIANCE_TV_WALL MOUNT WITH BRACKET - 65_-11362946-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3F19"
    TX_furnBox "tv" "TX_L1_Furn_tv_002_APPLIANCE_TV_WALL MOUNT WITH BRACKET - 6" 1 "L1-tv-002" "none" "none" [161.5330,(-110.0080)] 1.4500 0.0500 0.000000000 1.000000000 #([161.5580,(-110.7330)],[161.5580,(-109.2830)],[161.5080,(-109.2830)],[161.5080,(-110.7330)]) "APPLIANCE_TV_WALL MOUNT WITH BRACKET - 65_" "APPLIANCE_TV_WALL MOUNT WITH BRACKET - 65_-11362946-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3E63"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_001_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-001" "none" "none" [152.0420,(-114.4880)] 0.6160 0.0680 (-0.712883356) 0.701282625 #([152.2854,(-114.6798)],[151.8463,(-114.2478)],[151.7986,(-114.2962)],[152.2377,(-114.7282)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "45E"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_002_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-002" "none" "none" [152.0420,(-109.3610)] 0.6160 0.0680 0.712883356 0.701282625 #([151.8463,(-109.6012)],[152.2854,(-109.1692)],[152.2377,(-109.1208)],[151.7986,(-109.5528)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "460"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_003_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-003" "none" "none" [152.1140,(-114.4170)] 0.6160 0.0680 (-0.712883356) 0.701282625 #([152.3574,(-114.6088)],[151.9183,(-114.1768)],[151.8706,(-114.2252)],[152.3097,(-114.6572)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "45F"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_004_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-004" "none" "none" [152.1140,(-109.4320)] 0.6160 0.0680 0.712883356 0.701282625 #([151.9183,(-109.6722)],[152.3574,(-109.2402)],[152.3097,(-109.1918)],[151.8706,(-109.6238)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "461"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_005_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-005" "none" "none" [153.5710,(-105.8830)] 0.6160 0.0680 0.250717936 0.968060182 #([153.5267,(-106.1897)],[153.6811,(-105.5934)],[153.6153,(-105.5763)],[153.4609,(-106.1726)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "462"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_006_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-006" "none" "none" [153.6670,(-105.9090)] 0.6160 0.0680 0.250717936 0.968060182 #([153.6227,(-106.2157)],[153.7771,(-105.6194)],[153.7113,(-105.6023)],[153.5569,(-106.1986)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "463"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_007_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-007" "none" "none" [155.1320,(-105.0630)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([155.4379,(-105.1124)],[154.8442,(-104.9481)],[154.8261,(-105.0136)],[155.4198,(-105.1779)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3F4"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_008_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-008" "none" "none" [155.1580,(-104.9670)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([155.4639,(-105.0164)],[154.8702,(-104.8521)],[154.8521,(-104.9176)],[155.4458,(-105.0819)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3F3"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_009_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-009" "none" "none" [157.9460,(-105.8830)] 0.6160 0.0680 0.250717936 0.968060182 #([157.9017,(-106.1897)],[158.0561,(-105.5934)],[157.9903,(-105.5763)],[157.8359,(-106.1726)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3EF"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_010_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-010" "none" "none" [158.0420,(-105.9090)] 0.6160 0.0680 0.250717936 0.968060182 #([157.9977,(-106.2157)],[158.1521,(-105.6194)],[158.0863,(-105.6023)],[157.9319,(-106.1986)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3F1"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_011_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-011" "none" "none" [159.5070,(-105.0630)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([159.8129,(-105.1124)],[159.2192,(-104.9481)],[159.2011,(-105.0136)],[159.7948,(-105.1779)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3F2"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_012_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-012" "none" "none" [159.5330,(-104.9670)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([159.8389,(-105.0164)],[159.2452,(-104.8521)],[159.2271,(-104.9176)],[159.8208,(-105.0819)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3F0"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_013_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-013" "none" "none" [162.3210,(-105.8830)] 0.6160 0.0680 0.250717936 0.968060182 #([162.2767,(-106.1897)],[162.4311,(-105.5934)],[162.3653,(-105.5763)],[162.2109,(-106.1726)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3EB"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_014_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-014" "none" "none" [162.4170,(-105.9090)] 0.6160 0.0680 0.250717936 0.968060182 #([162.3727,(-106.2157)],[162.5271,(-105.6194)],[162.4613,(-105.6023)],[162.3069,(-106.1986)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3ED"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_015_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-015" "none" "none" [163.8820,(-105.0630)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([164.1879,(-105.1124)],[163.5942,(-104.9481)],[163.5761,(-105.0136)],[164.1698,(-105.1779)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3EE"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_016_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-016" "none" "none" [163.9080,(-104.9670)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([164.2139,(-105.0164)],[163.6202,(-104.8521)],[163.6021,(-104.9176)],[164.1958,(-105.0819)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3EC"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_017_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-017" "none" "none" [166.6960,(-105.8830)] 0.6160 0.0680 0.250717936 0.968060182 #([166.6517,(-106.1897)],[166.8061,(-105.5934)],[166.7403,(-105.5763)],[166.5859,(-106.1726)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3E7"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_018_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-018" "none" "none" [166.7920,(-105.9090)] 0.6160 0.0680 0.250717936 0.968060182 #([166.7477,(-106.2157)],[166.9021,(-105.6194)],[166.8363,(-105.6023)],[166.6819,(-106.1986)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3E9"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_019_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-019" "none" "none" [168.2570,(-105.0630)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([168.5629,(-105.1124)],[167.9692,(-104.9481)],[167.9511,(-105.0136)],[168.5448,(-105.1779)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3EA"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_020_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-020" "none" "none" [168.2830,(-104.9670)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([168.5889,(-105.0164)],[167.9952,(-104.8521)],[167.9771,(-104.9176)],[168.5708,(-105.0819)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3E8"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_021_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-021" "none" "none" [171.0710,(-105.8830)] 0.6160 0.0680 0.250717936 0.968060182 #([171.0267,(-106.1897)],[171.1811,(-105.5934)],[171.1153,(-105.5763)],[170.9609,(-106.1726)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "39C"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_022_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-022" "none" "none" [171.1670,(-105.9090)] 0.6160 0.0680 0.250717936 0.968060182 #([171.1227,(-106.2157)],[171.2771,(-105.6194)],[171.2113,(-105.6023)],[171.0569,(-106.1986)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11356429-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3E5"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_023_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-023" "none" "none" [172.6320,(-105.0630)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([172.9379,(-105.1124)],[172.3442,(-104.9481)],[172.3261,(-105.0136)],[172.9198,(-105.1779)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3E6"
    TX_furnBox "curtain" "TX_L1_Furn_curtain_024_CURTAIN_LINEAR_SINGLE - DB01" 1 "L1-curtain-024" "none" "none" [172.6580,(-104.9670)] 0.6160 0.0680 (-0.963770247) 0.266733784 #([172.9639,(-105.0164)],[172.3702,(-104.8521)],[172.3521,(-104.9176)],[172.9458,(-105.0819)]) "CURTAIN_LINEAR_SINGLE - DB01" "CURTAIN_LINEAR_SINGLE - DB01-11357310-GENERAL ARRANGEMENT PLAN" "Q-SPCQ" "3C1"
    TX_furnBox "lamp" "TX_L1_Furn_lamp_001_LAMP_TABLE LAMP_003_ANTIFONI - DL-08" 1 "L1-lamp-001" "none" "none" [154.7100,(-106.7990)] 0.5070 0.1980 0.925209718 0.379456160 #([154.5130,(-106.9868)],[154.9821,(-106.7944)],[154.9070,(-106.6112)],[154.4379,(-106.8036)]) "LAMP_TABLE LAMP_003_ANTIFONI - DL-08" "LAMP_TABLE LAMP_003_ANTIFONI - DL-08-13906887-FURNITURE PLAN" "Q-SPCQ" "3F5D"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_001_BASIN - PB-01" 1 "L1-sanitary-001" "none" "none" [158.5980,(-113.5870)] 0.5900 0.3800 0.000000000 1.000000000 #([158.7880,(-113.8820)],[158.7880,(-113.2920)],[158.4080,(-113.2920)],[158.4080,(-113.8820)]) "BASIN - PB-01" "BASIN - PB-01-11560490-GENERAL ARRANGEMENT PLAN" "P-SANR-FIXT" "3A0F"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_002_Faucet-Lavatory-KOHLER-Hint-K-97093 - PB" 1 "L1-sanitary-002" "none" "none" [158.8010,(-113.5870)] 0.3520 0.1300 0.000000000 1.000000000 #([158.8660,(-113.7630)],[158.8660,(-113.4110)],[158.7360,(-113.4110)],[158.7360,(-113.7630)]) "Faucet-Lavatory-KOHLER-Hint-K-97093 - PB-02" "Faucet-Lavatory-KOHLER-Hint-K-97093 - PB-02-V108-FURNITURE PLAN - EXECUTIVE SUITE" "P-SANR-FIXT" "3A25"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_003_Faucet-Lavatory-KOHLER-Hint-K-97093 - PB" 1 "L1-sanitary-003" "none" "none" [166.4810,(-109.2360)] 0.3520 0.1300 0.000000000 1.000000000 #([166.5460,(-109.4120)],[166.5460,(-109.0600)],[166.4160,(-109.0600)],[166.4160,(-109.4120)]) "Faucet-Lavatory-KOHLER-Hint-K-97093 - PB-02" "Faucet-Lavatory-KOHLER-Hint-K-97093 - PB-02-V108-FURNITURE PLAN - EXECUTIVE SUITE" "P-SANR-FIXT" "3BCC"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_004_Faucet-Lavatory-KOHLER-Hint-K-97093 - PB" 1 "L1-sanitary-004" "none" "none" [166.4810,(-108.2630)] 0.3520 0.1300 0.000000000 1.000000000 #([166.5460,(-108.4390)],[166.5460,(-108.0870)],[166.4160,(-108.0870)],[166.4160,(-108.4390)]) "Faucet-Lavatory-KOHLER-Hint-K-97093 - PB-02" "Faucet-Lavatory-KOHLER-Hint-K-97093 - PB-02-V108-FURNITURE PLAN - EXECUTIVE SUITE" "P-SANR-FIXT" "3BCE"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_005_BASIN - PB-01" 1 "L1-sanitary-005" "none" "none" [166.6830,(-109.2360)] 0.5900 0.3800 0.000000000 1.000000000 #([166.8730,(-109.5310)],[166.8730,(-108.9410)],[166.4930,(-108.9410)],[166.4930,(-109.5310)]) "BASIN - PB-01" "BASIN - PB-01-11560490-GENERAL ARRANGEMENT PLAN" "P-SANR-FIXT" "3BCB"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_006_BASIN - PB-01" 1 "L1-sanitary-006" "none" "none" [166.6830,(-108.2630)] 0.5900 0.3800 0.000000000 1.000000000 #([166.8730,(-108.5580)],[166.8730,(-107.9680)],[166.4930,(-107.9680)],[166.4930,(-108.5580)]) "BASIN - PB-01" "BASIN - PB-01-11560490-GENERAL ARRANGEMENT PLAN" "P-SANR-FIXT" "3BCD"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_007_metropol_3_hole_rim_mounted_single_lever" 1 "L1-sanitary-007" "none" "none" [167.6000,(-105.6520)] 0.3140 0.2530 0.873092319 0.487554922 #([167.5246,(-105.8390)],[167.7988,(-105.6859)],[167.6754,(-105.4650)],[167.4012,(-105.6181)]) "metropol_3_hole_rim_mounted_single_lever_bath_mixer_with_lever_handle_32551000 - PB-11" "metropol_3_hole_rim_mounted_single_lever_bath_mixer_with_lever_handle_32551000 - PB-11-12438235-LEVEL 16 FURNITURE PLAN" "P-SANR-FIXT" "3B76"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_008_MEISTERST_CK_CENTRO_DUO_OVAL_750x1700x48" 1 "L1-sanitary-008" "none" "none" [167.7900,(-105.9470)] 1.7120 0.7470 0.866025404 0.500000000 #([167.2354,(-106.6985)],[168.7181,(-105.8425)],[168.3446,(-105.1955)],[166.8619,(-106.0515)]) "MEISTERST_CK_CENTRO_DUO_OVAL_750x1700x485 - PB-10" "MEISTERST_CK_CENTRO_DUO_OVAL_750x1700x485 - PB-10-11761122-GENERAL ARRANGEMENT PLAN" "P-SANR-FIXT" "3B1A"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_009_loose shapes on P-SANR-FIXT" 1 "L1-sanitary-009" "none" "none" [169.5450,(-108.9680)] 0.1340 0.1340 1.000000000 0.000000000 #([169.4780,(-109.0350)],[169.6120,(-109.0350)],[169.6120,(-108.9010)],[169.4780,(-108.9010)]) "loose shapes on P-SANR-FIXT" "none" "P-SANR-FIXT" "none"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_010_SHOWER WALL BASE - PF21" 1 "L1-sanitary-010" "none" "none" [169.6000,(-108.0570)] 0.2130 0.1240 (-0.804686606) 0.593699811 #([169.7225,(-108.0703)],[169.5511,(-107.9439)],[169.4775,(-108.0437)],[169.6489,(-108.1701)]) "SHOWER WALL BASE - PF21" "SHOWER WALL BASE - PF21-11399860-GENERAL ARRANGEMENT PLAN" "P-SANR-FIXT" "3D19"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_011_FFAS4950-709500BT0 - A6413AA - CERATHERM" 1 "L1-sanitary-011" "none" "none" [169.6510,(-108.0770)] 0.3050 0.1060 0.000000000 1.000000000 #([169.7040,(-108.2295)],[169.7040,(-107.9245)],[169.5980,(-107.9245)],[169.5980,(-108.2295)]) "FFAS4950-709500BT0 - A6413AA - CERATHERM E SPRCHOVA BATERIE TERMOSTATICKA NASTENNA" "FFAS4950-709500BT0 - A6413AA - CERATHERM E SPRCHOVA BATERIE TERMOSTATICKA NASTENNA-11399829-GENERAL ARRANGEMENT PLAN" "P-SANR-FIXT" "3D9F"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_012_metropol_3_hole_rim_mounted_single_lever" 1 "L1-sanitary-012" "none" "none" [172.4080,(-111.2560)] 0.3140 0.2530 0.620600508 0.784126909 #([172.4098,(-111.4576)],[172.6046,(-111.2114)],[172.4062,(-111.0544)],[172.2114,(-111.3006)]) "metropol_3_hole_rim_mounted_single_lever_bath_mixer_with_lever_handle_32551000 - PB-11" "metropol_3_hole_rim_mounted_single_lever_bath_mixer_with_lever_handle_32551000 - PB-11-12054607-GENERAL ARRANGEMENT PLAN - KING CORNER" "P-SANR-FIXT" "3964"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_013_loose shapes on P-SANR-FIXT" 1 "L1-sanitary-013" "none" "none" [172.6050,(-114.4080)] 0.0980 0.0980 0.197828427 0.980236662 #([172.6433,(-114.4657)],[172.6627,(-114.3697)],[172.5667,(-114.3503)],[172.5473,(-114.4463)]) "loose shapes on P-SANR-FIXT" "none" "P-SANR-FIXT" "none"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_014_loose shapes on P-SANR-FIXT" 1 "L1-sanitary-014" "none" "none" [173.1200,(-111.4820)] 1.7100 0.7530 1.000000000 0.000000000 #([172.2650,(-111.8585)],[173.9750,(-111.8585)],[173.9750,(-111.1055)],[172.2650,(-111.1055)]) "loose shapes on P-SANR-FIXT" "none" "P-SANR-FIXT" "none"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_015_loose shapes on P-SANR-FIXT" 1 "L1-sanitary-015" "none" "none" [173.1200,(-111.4630)] 1.1290 0.4000 1.000000000 0.000000000 #([172.5555,(-111.6630)],[173.6845,(-111.6630)],[173.6845,(-111.2630)],[172.5555,(-111.2630)]) "loose shapes on P-SANR-FIXT" "none" "P-SANR-FIXT" "none"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_016_loose shapes on P-SANR-FIXT" 1 "L1-sanitary-016" "none" "none" [173.1200,(-111.4630)] 1.5680 0.6400 1.000000000 0.000000000 #([172.3360,(-111.7830)],[173.9040,(-111.7830)],[173.9040,(-111.1430)],[172.3360,(-111.1430)]) "loose shapes on P-SANR-FIXT" "none" "P-SANR-FIXT" "none"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_017_PLUMBING FIXTURE_FLOOR DRAIN - PF05" 1 "L1-sanitary-017" "none" "none" [173.2430,(-114.3590)] 0.1000 0.1000 1.000000000 0.000000000 #([173.1930,(-114.4090)],[173.2930,(-114.4090)],[173.2930,(-114.3090)],[173.1930,(-114.3090)]) "PLUMBING FIXTURE_FLOOR DRAIN - PF05" "PLUMBING FIXTURE_FLOOR DRAIN - PF05-2048745-BATHROOM ELECTRICAL PLAN" "P-SANR-FIXT" "36AF"
    TX_furnBox "sanitary" "TX_L1_Furn_sanitary_018_axor_universal_roll_holder_42836000 - Ch" 1 "L1-sanitary-018" "none" "none" [173.3290,(-114.0750)] 0.1350 0.0790 0.000000000 1.000000000 #([173.3685,(-114.1425)],[173.3685,(-114.0075)],[173.2895,(-114.0075)],[173.2895,(-114.1425)]) "axor_universal_roll_holder_42836000 - Chrome 000" "axor_universal_roll_holder_42836000 - Chrome 000-2215888-BATHROOM ELECTRICAL PLAN" "P-SANR-FIXT" "367F"
    TX_furnBox "appliance" "TX_L1_Furn_appliance_001_MINI BAR - MINI BAR" 1 "L1-appliance-001" "none" "none" [161.9420,(-106.8920)] 0.9880 0.8680 0.000000000 1.000000000 #([162.3760,(-107.3860)],[162.3760,(-106.3980)],[161.5080,(-106.3980)],[161.5080,(-107.3860)]) "MINI BAR - MINI BAR" "MINI BAR - MINI BAR-12122978-FURNITURE PLAN - EXECUTIVE SUITE" "Q-CASE-HDLN" "4052"
    TX_furnBox "appliance" "TX_L1_Furn_appliance_002_MINI BAR - MINI BAR" 1 "L1-appliance-002" "none" "none" [170.7120,(-107.3430)] 0.9880 0.8680 0.000000000 1.000000000 #([171.1460,(-107.8370)],[171.1460,(-106.8490)],[170.2780,(-106.8490)],[170.2780,(-107.8370)]) "MINI BAR - MINI BAR" "MINI BAR - MINI BAR-12122978-FURNITURE PLAN - EXECUTIVE SUITE" "Q-CASE-HDLN" "1238"
    TX_furnBox "bed" "TX_L1_Furn_bed_001_BED_KING SIZE_NO HEADBOARD1 - CG-01 2" 1 "L1-bed-001" "none" "none" [165.1470,(-109.9870)] 1.9310 1.8300 1.000000000 0.000000000 #([164.1815,(-110.9020)],[166.1125,(-110.9020)],[166.1125,(-109.0720)],[164.1815,(-109.0720)]) "BED_KING SIZE_NO HEADBOARD1 - CG-01 2" "BED_KING SIZE_NO HEADBOARD1 - CG-01 2-13749030-GENERAL ARRANGEMENT PLAN" "I-FURN" "3A4E"
    TX_furnBox "bed" "TX_L1_Furn_bed_002_BED_SINGLE SIZE_URBAN LADDER_COVELO_STOR" 1 "L1-bed-002" "none" "none" [173.1310,(-109.7040)] 1.9750 1.3800 1.000000000 0.000000000 #([172.1435,(-110.3940)],[174.1185,(-110.3940)],[174.1185,(-109.0140)],[172.1435,(-109.0140)]) "BED_SINGLE SIZE_URBAN LADDER_COVELO_STORAGE SINGLE BED - CG-02" "BED_SINGLE SIZE_URBAN LADDER_COVELO_STORAGE SINGLE BED - CG-02-V60-GENERAL ARRANGEMENT PLAN" "I-FURN" "1190"
    TX_furnBox "bed" "TX_L1_Furn_bed_003_BED_SINGLE SIZE_URBAN LADDER_COVELO_STOR" 1 "L1-bed-003" "none" "none" [173.1310,(-107.4990)] 1.9750 1.3800 1.000000000 0.000000000 #([172.1435,(-108.1890)],[174.1185,(-108.1890)],[174.1185,(-106.8090)],[172.1435,(-106.8090)]) "BED_SINGLE SIZE_URBAN LADDER_COVELO_STORAGE SINGLE BED - CG-02" "BED_SINGLE SIZE_URBAN LADDER_COVELO_STORAGE SINGLE BED - CG-02-13832700-GENERAL ARRANGEMENT PLAN" "I-FURN" "1154"
    TX_furnBox "seat" "TX_L1_Furn_seat_001_chair" 1 "L1-seat-001" "none" "none" [154.7030,(-105.9780)] 0.6470 0.6320 (-0.498336430) 0.866983738 #([155.1382,(-106.1010)],[154.8158,(-105.5401)],[154.2678,(-105.8550)],[154.5902,(-106.4159)]) "chair" "chair" "I-FURN-CHAR" "3F89"
    TX_furnBox "seat" "TX_L1_Furn_seat_002_chair" 1 "L1-seat-002" "none" "none" [155.3810,(-107.0460)] 0.6470 0.6320 (-0.981793322) 0.189952292 #([155.7586,(-106.7972)],[155.1234,(-106.6743)],[155.0034,(-107.2948)],[155.6386,(-107.4177)]) "chair" "chair" "I-FURN-CHAR" "3F44"
    TX_furnBox "sofa" "TX_L1_Furn_sofa_001_L16_SOFA_TYPE 1 - SE-14" 1 "L1-sofa-001" "none" "none" [163.9310,(-109.9870)] 1.5000 0.5000 0.000000000 1.000000000 #([164.1810,(-110.7370)],[164.1810,(-109.2370)],[163.6810,(-109.2370)],[163.6810,(-110.7370)]) "L16_SOFA_TYPE 1 - SE-14" "L16_SOFA_TYPE 1 - SE-14-13757199-GENERAL ARRANGEMENT PLAN" "I-FURN" "3AC9"
    TX_furnBox "table" "TX_L1_Furn_table_001_WORKING DESK_KING TYPE1 - WORKING DESK_K" 1 "L1-table-001" "none" "none" [170.3460,(-108.6020)] 1.3500 0.1250 0.000000000 1.000000000 #([170.4085,(-109.2770)],[170.4085,(-107.9270)],[170.2835,(-107.9270)],[170.2835,(-109.2770)]) "WORKING DESK_KING TYPE1 - WORKING DESK_KING TYPE" "WORKING DESK_KING TYPE1 - WORKING DESK_KING TYPE-13832699-GENERAL ARRANGEMENT PLAN" "Q-CASE" "4A6"
    TX_furnBox "coffee-table" "TX_L1_Furn_coffee-table_001_coffee table 1" 1 "L1-coffee-table-001" "none" "none" [159.0160,(-109.3070)] 1.8550 1.1710 (-0.141246807) 0.989974414 #([159.7266,(-110.1425)],[159.4646,(-108.3061)],[158.3054,(-108.4715)],[158.5674,(-110.3079)]) "coffee table 1" "coffee table 1" "I-FURN" "3F11"
    TX_furnBox "coffee-table" "TX_L1_Furn_coffee-table_002_TABLE COFFEE_CIRCLE - 400R" 1 "L1-coffee-table-002" "none" "none" [159.4000,(-106.0930)] 0.3960 0.3960 0.988782465 0.149362771 #([159.2338,(-106.3184)],[159.6254,(-106.2592)],[159.5662,(-105.8676)],[159.1746,(-105.9268)]) "TABLE COFFEE_CIRCLE - 400R" "TABLE COFFEE_CIRCLE - 400R-12567706-FURNITURE PLAN - EXECUTIVE SUITE" "I-FURN-CHAR" "3F1B"
    TX_furnBox "coffee-table" "TX_L1_Furn_coffee-table_003_TABLE COFFEE_CIRCLE - TA-02" 1 "L1-coffee-table-003" "none" "none" [163.9220,(-106.7450)] 0.8900 0.8900 0.955587503 0.294707523 #([163.6279,(-107.3014)],[164.4784,(-107.0391)],[164.2161,(-106.1886)],[163.3656,(-106.4509)]) "TABLE COFFEE_CIRCLE - TA-02" "TABLE COFFEE_CIRCLE - TA-02-11735035-FURNITURE PLAN - KING CORNER" "I-FURN" "4018"
    TX_furnBox "coffee-table" "TX_L1_Furn_coffee-table_004_TABLE_BEDSIDE_ROUND WITH 2 DRAWER - TA-0" 1 "L1-coffee-table-004" "none" "none" [165.8670,(-111.2470)] 0.5450 0.5420 0.980236662 0.197828427 #([165.6535,(-111.5666)],[166.1877,(-111.4587)],[166.0805,(-110.9274)],[165.5463,(-111.0353)]) "TABLE_BEDSIDE_ROUND WITH 2 DRAWER - TA-01" "TABLE_BEDSIDE_ROUND WITH 2 DRAWER - TA-01-11828395-GENERAL ARRANGEMENT PLAN" "I-FURN" "3AE0"
    TX_furnBox "coffee-table" "TX_L1_Furn_coffee-table_005_TABLE_BEDSIDE_ROUND WITH 2 DRAWER - TA-0" 1 "L1-coffee-table-005" "none" "none" [165.8670,(-108.7270)] 0.5450 0.5420 (-0.980236662) 0.197828427 #([166.1877,(-108.5153)],[165.6535,(-108.4074)],[165.5463,(-108.9387)],[166.0805,(-109.0466)]) "TABLE_BEDSIDE_ROUND WITH 2 DRAWER - TA-01" "TABLE_BEDSIDE_ROUND WITH 2 DRAWER - TA-01-11828395-GENERAL ARRANGEMENT PLAN" "I-FURN" "3AF4"
    TX_furnBox "coffee-table" "TX_L1_Furn_coffee-table_006_TABLE COFFEE_CIRCLE - 400R" 1 "L1-coffee-table-006" "none" "none" [168.5390,(-106.2310)] 0.3960 0.3960 0.943164671 0.332325750 #([168.4181,(-106.4835)],[168.7915,(-106.3519)],[168.6599,(-105.9785)],[168.2865,(-106.1101)]) "TABLE COFFEE_CIRCLE - 400R" "TABLE COFFEE_CIRCLE - 400R-12567706-FURNITURE PLAN - EXECUTIVE SUITE" "I-FURN-CHAR" "3BAC"
    TX_furnBox "coffee-table" "TX_L1_Furn_coffee-table_007_TABLE COFFEE_CIRCLE - TA-02" 1 "L1-coffee-table-007" "none" "none" [172.7670,(-105.7740)] 0.8900 0.8900 0.978938712 0.204154350 #([172.4222,(-106.3005)],[173.2935,(-106.1188)],[173.1118,(-105.2475)],[172.2405,(-105.4292)]) "TABLE COFFEE_CIRCLE - TA-02" "TABLE COFFEE_CIRCLE - TA-02-11735035-FURNITURE PLAN - KING CORNER" "I-FURN" "39AF"
    TX_furnBox "coffee-table" "TX_L1_Furn_coffee-table_008_TABLE_BEDSIDE - TA-03" 1 "L1-coffee-table-008" "none" "none" [173.9560,(-108.6020)] 0.5600 0.5360 0.000000000 1.000000000 #([174.2240,(-108.8820)],[174.2240,(-108.3220)],[173.6880,(-108.3220)],[173.6880,(-108.8820)]) "TABLE_BEDSIDE - TA-03" "TABLE_BEDSIDE - TA-03-13826992-GENERAL ARRANGEMENT PLAN" "I-FURN" "11CC"
    TX_furnBox "cabinet" "TX_L1_Furn_cabinet_001_loose shapes on Q-CASE" 1 "L1-cabinet-001" "none" "none" [166.1590,(-109.9870)] 1.9400 0.1050 0.000000000 1.000000000 #([166.2115,(-110.9570)],[166.2115,(-109.0170)],[166.1065,(-109.0170)],[166.1065,(-110.9570)]) "loose shapes on Q-CASE" "none" "Q-CASE" "none"
    TX_furnBox "cabinet" "TX_L1_Furn_cabinet_002_loose shapes on Q-CASE" 1 "L1-cabinet-002" "none" "none" [174.2010,(-108.6130)] 4.6960 0.1650 0.000000000 1.000000000 #([174.2835,(-110.9610)],[174.2835,(-106.2650)],[174.1185,(-106.2650)],[174.1185,(-110.9610)]) "loose shapes on Q-CASE" "none" "Q-CASE" "none"
    TX_furnBox "other" "TX_L1_Furn_other_001_Gruppo-19" 1 "L1-other-001" "none" "none" [152.3470,(-112.5560)] 0.6170 0.5920 0.999993908 0.003490651 #([152.0395,(-112.8531)],[152.6565,(-112.8509)],[152.6545,(-112.2589)],[152.0375,(-112.2611)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F37"
    TX_furnBox "other" "TX_L1_Furn_other_002_Gruppo-19" 1 "L1-other-002" "none" "none" [152.3470,(-111.9240)] 0.6170 0.5920 0.999993908 0.003490651 #([152.0395,(-112.2211)],[152.6565,(-112.2189)],[152.6545,(-111.6269)],[152.0375,(-111.6291)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F36"
    TX_furnBox "other" "TX_L1_Furn_other_003_Gruppo-19" 1 "L1-other-003" "none" "none" [152.3470,(-111.2920)] 0.6170 0.5920 0.999993908 0.003490651 #([152.0395,(-111.5891)],[152.6565,(-111.5869)],[152.6545,(-110.9949)],[152.0375,(-110.9971)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F35"
    TX_furnBox "other" "TX_L1_Furn_other_004_Gruppo-19" 1 "L1-other-004" "none" "none" [152.3470,(-110.6600)] 0.6170 0.5920 0.999993908 0.003490651 #([152.0395,(-110.9571)],[152.6565,(-110.9549)],[152.6545,(-110.3629)],[152.0375,(-110.3651)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F34"
    TX_furnBox "other" "TX_L1_Furn_other_005_Gruppo-19" 1 "L1-other-005" "none" "none" [152.3530,(-113.1920)] 0.6170 0.5920 0.999994502 0.003316120 #([152.0455,(-113.4890)],[152.6625,(-113.4870)],[152.6605,(-112.8950)],[152.0435,(-112.8970)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F38"
    TX_furnBox "other" "TX_L1_Furn_other_006_loose shapes on I-FURN" 1 "L1-other-006" "none" "none" [152.6830,(-115.5340)] 2.0300 0.6000 0.000000000 1.000000000 #([152.9830,(-116.5490)],[152.9830,(-114.5190)],[152.3830,(-114.5190)],[152.3830,(-116.5490)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_007_loose shapes on I-FURN" 1 "L1-other-007" "none" "none" [152.6830,(-108.3150)] 2.0300 0.6000 0.000000000 1.000000000 #([152.9830,(-109.3300)],[152.9830,(-107.3000)],[152.3830,(-107.3000)],[152.3830,(-109.3300)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_008_loose shapes on I-FURN" 1 "L1-other-008" "none" "none" [153.2450,(-111.9240)] 3.3010 1.1000 0.000000000 1.000000000 #([153.7950,(-113.5745)],[153.7950,(-110.2735)],[152.6950,(-110.2735)],[152.6950,(-113.5745)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_009_Gruppo-19" 1 "L1-other-009" "none" "none" [154.1280,(-113.1920)] 0.6170 0.5920 (-0.999994502) 0.003316120 #([154.4375,(-112.8970)],[153.8205,(-112.8950)],[153.8185,(-113.4870)],[154.4355,(-113.4890)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F33"
    TX_furnBox "other" "TX_L1_Furn_other_010_Gruppo-19" 1 "L1-other-010" "none" "none" [154.1340,(-112.5560)] 0.6170 0.5920 (-0.999994502) 0.003316120 #([154.4435,(-112.2610)],[153.8265,(-112.2590)],[153.8245,(-112.8510)],[154.4415,(-112.8530)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F32"
    TX_furnBox "other" "TX_L1_Furn_other_011_Gruppo-19" 1 "L1-other-011" "none" "none" [154.1340,(-111.9240)] 0.6170 0.5920 (-0.999994502) 0.003316120 #([154.4435,(-111.6290)],[153.8265,(-111.6270)],[153.8245,(-112.2190)],[154.4415,(-112.2210)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F31"
    TX_furnBox "other" "TX_L1_Furn_other_012_Gruppo-19" 1 "L1-other-012" "none" "none" [154.1340,(-111.2920)] 0.6170 0.5920 (-0.999994502) 0.003316120 #([154.4435,(-110.9970)],[153.8265,(-110.9950)],[153.8245,(-111.5870)],[154.4415,(-111.5890)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F30"
    TX_furnBox "other" "TX_L1_Furn_other_013_Gruppo-19" 1 "L1-other-013" "none" "none" [154.1340,(-110.6600)] 0.6170 0.5920 (-0.999994502) 0.003316120 #([154.4435,(-110.3650)],[153.8265,(-110.3630)],[153.8245,(-110.9550)],[154.4415,(-110.9570)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3F2F"
    TX_furnBox "other" "TX_L1_Furn_other_014_loose shapes on I-FURN" 1 "L1-other-014" "none" "none" [155.0780,(-106.5680)] 1.5000 0.6000 0.862336978 0.506334807 #([154.5831,(-107.2065)],[155.8767,(-106.4469)],[155.5729,(-105.9295)],[154.2793,(-106.6891)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_015_loose shapes on I-FURN" 1 "L1-other-015" "none" "none" [155.8750,(-109.5110)] 1.8000 0.3000 0.000000000 1.000000000 #([156.0250,(-110.4110)],[156.0250,(-108.6110)],[155.7250,(-108.6110)],[155.7250,(-110.4110)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_016_loose shapes on I-FURN-FREE" 1 "L1-other-016" "none" "none" [156.8140,(-108.7600)] 4.6830 1.6420 0.228860604 0.973459205 #([157.0773,(-111.2272)],[158.1491,(-106.6685)],[156.5507,(-106.2928)],[155.4789,(-110.8515)]) "loose shapes on I-FURN-FREE" "none" "I-FURN-FREE" "none"
    TX_furnBox "other" "TX_L1_Furn_other_017_loose shapes on I-FURN" 1 "L1-other-017" "none" "none" [158.6320,(-111.2630)] 0.7000 0.5000 1.000000000 0.000000000 #([158.2820,(-111.5130)],[158.9820,(-111.5130)],[158.9820,(-111.0130)],[158.2820,(-111.0130)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_018_Gruppo-16" 1 "L1-other-018" "none" "none" [158.7630,(-106.2240)] 0.6850 0.6250 (-0.452123386) 0.891955405 #([159.1966,(-106.3882)],[158.8869,(-105.7772)],[158.3294,(-106.0598)],[158.6391,(-106.6708)]) "Gruppo-16" "Gruppo-16" "I-FURN-CHAR" "3F1C"
    TX_furnBox "other" "TX_L1_Furn_other_019_loose shapes on I-FURN" 1 "L1-other-019" "none" "none" [159.1580,(-113.7370)] 1.0000 0.3000 0.000000000 1.000000000 #([159.3080,(-114.2370)],[159.3080,(-113.2370)],[159.0080,(-113.2370)],[159.0080,(-114.2370)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_020_loose shapes on I-FURN" 1 "L1-other-020" "none" "none" [159.3790,(-111.2630)] 0.7000 0.5000 1.000000000 0.000000000 #([159.0290,(-111.5130)],[159.7290,(-111.5130)],[159.7290,(-111.0130)],[159.0290,(-111.0130)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_021_Gruppo-16" 1 "L1-other-021" "none" "none" [160.0340,(-106.2210)] 0.6850 0.6250 0.447446942 0.894310480 #([160.1602,(-106.6671)],[160.4667,(-106.0545)],[159.9078,(-105.7749)],[159.6013,(-106.3875)]) "Gruppo-16" "Gruppo-16" "I-FURN-CHAR" "3F29"
    TX_furnBox "other" "TX_L1_Furn_other_022_loose shapes on I-FURN" 1 "L1-other-022" "none" "none" [160.8330,(-110.0110)] 2.6500 0.3500 0.000000000 1.000000000 #([161.0080,(-111.3360)],[161.0080,(-108.6860)],[160.6580,(-108.6860)],[160.6580,(-111.3360)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_023_loose shapes on I-FURN" 1 "L1-other-023" "none" "none" [161.6830,(-110.0110)] 2.0500 0.3500 0.000000000 1.000000000 #([161.8580,(-111.0360)],[161.8580,(-108.9860)],[161.5080,(-108.9860)],[161.5080,(-111.0360)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_024_Gruppo-19" 1 "L1-other-024" "none" "none" [163.7120,(-107.5990)] 0.6170 0.5920 0.133467289 0.991053219 #([163.9642,(-107.9442)],[164.0465,(-107.3328)],[163.4598,(-107.2538)],[163.3775,(-107.8652)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "4051"
    TX_furnBox "other" "TX_L1_Furn_other_025_loose shapes on I-FURN" 1 "L1-other-025" "none" "none" [164.4150,(-109.9870)] 3.4500 2.0880 0.000000000 1.000000000 #([165.4590,(-111.7120)],[165.4590,(-108.2620)],[163.3710,(-108.2620)],[163.3710,(-111.7120)]) "loose shapes on I-FURN" "none" "I-FURN" "none"
    TX_furnBox "other" "TX_L1_Furn_other_026_Gruppo-19" 1 "L1-other-026" "none" "none" [164.7970,(-106.7430)] 0.6170 0.5920 (-0.994985989) 0.100014405 #([165.1336,(-106.4793)],[164.5197,(-106.4176)],[164.4604,(-107.0067)],[165.0743,(-107.0684)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "3FDC"
    TX_furnBox "other" "TX_L1_Furn_other_027_Gruppo-19" 1 "L1-other-027" "none" "none" [172.1150,(-105.7650)] 0.6170 0.5920 (-0.723328792) 0.690503772 #([172.5425,(-105.7639)],[172.0962,(-105.3379)],[171.6875,(-105.7661)],[172.1338,(-106.1921)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "39AD"
    TX_furnBox "other" "TX_L1_Furn_other_028_Gruppo-19" 1 "L1-other-028" "none" "none" [173.3620,(-105.7570)] 0.6170 0.5920 0.714472680 0.699663341 #([173.3487,(-106.1843)],[173.7895,(-105.7526)],[173.3753,(-105.3297)],[172.9345,(-105.7614)]) "Gruppo-19" "Gruppo-19" "I-FURN-CHAR" "399F"
)
-- The build's furniture step: materials, levels, every box.
fn TX_furnRun =
(
    TX_furnMakeMaterials()
    TX_furnSetLevels()
    TX_furnAll()
)
-- For every floor, its level as the scene has it: the most common value (to the millimetre) of z minus TX_base over the
-- objects that carry TX_floor and TX_base. Sets TX_furnLevels for the floors it finds and returns how many.
fn TX_furnSceneLevels =
(
    local fis = #()
    local mms = #()
    local cnt = #()
    for o in objects where (getUserProp o "TX_floor") != undefined and (getUserProp o "TX_base") != undefined do
    (
        local fi = (TX_furnNum (getUserProp o "TX_floor")) as integer
        local mmv = (floor ((o.pos.z - (TX_furnNum (getUserProp o "TX_base"))) * 1000.0 + 0.5)) as integer
        local k = 0
        for j = 1 to fis.count where fis[j] == fi and mms[j] == mmv do k = j
        if k == 0 then ( append fis fi; append mms mmv; append cnt 1 )
        else cnt[k] += 1
    )
    local found = 0
    for f = 1 to TX_furnFloors.count do
    (
        local best = 0
        for j = 1 to fis.count where fis[j] == f and cnt[j] > best do
        (
            best = cnt[j]
            TX_furnLevels[f] = mms[j] / 1000.0
        )
        if best > 0 do found += 1
    )
    found
)
-- "Furniture boxes only": adds the boxes to a scene already built from this model and changes nothing else. It refuses, and
-- changes nothing, when boxes are there already or System Units are not metres. The placement shift comes from the hidden
-- datum TX_ORIGIN_DWG (shift = minus its x, y) and each level from the objects that carry TX_floor and TX_base;
-- what it cannot find it takes from the window (the tick box and the level spinners), and says so. It reports in message boxes
-- of its own (the Build button's message is written for parts), so TX_build returns false after it.
fn TX_furnAdd =
(
    if TX_furnWant == false then
    (
        messageBox "Tick Build furniture boxes as well. Nothing in this scene has been changed." title:"TEST2"
        return false
    )
    if abs(units.systemScale - 1.0) > 0.0001 or units.systemType != #meters then
    (
        messageBox "This scene's System Units are not metres, so the boxes would come out the wrong size. Nothing in this scene has been changed." title:"TEST2"
        return false
    )
    local existing = 0
    for o in objects where (getUserProp o "TX_furn") != undefined or (matchPattern o.layer.name pattern:"TX_*_Furn_*") do existing += 1
    if existing > 0 then
    (
        messageBox ("This scene already has furniture boxes (" + (existing as string) + " objects). Nothing in this scene has been changed.") title:"TEST2"
        return false
    )
    local t0 = timeStamp()
    local notes = ""
    local datum = undefined
    for o in objects where o.name == "TX_ORIGIN_DWG" do datum = o
    if datum == undefined then notes += "The origin datum TX_ORIGIN_DWG was not found, so the boxes are placed by the tick box At the drawing's own coordinates. "
    else TX_shift = [0.0 - datum.pos.x, 0.0 - datum.pos.y]
    TX_nodes = #()
    TX_failed = #()
    TX_furnMakeMaterials()
    TX_furnSetLevels()
    local found = TX_furnSceneLevels()
    if found < TX_furnFloors.count then notes += "The level of " + ((TX_furnFloors.count - found) as string) + " floor(s) was not found in the scene, so the level spinners are used for it. "
    TX_furnAll()
    format "TX FURNITURE BOXES ADDED: % boxes in % s, % failed checks\n" TX_nodes.count ((timeStamp() - t0) / 1000.0) TX_failed.count
    for f in TX_failed do format "  check failed: %\n" f
    if notes != "" do messageBox notes title:"TEST2"
    if TX_failed.count == 0 then messageBox ("Added " + (TX_nodes.count as string) + " furniture boxes. Every box passed its height and position checks. Nothing else in this scene was changed. Save As to keep your .max file.") title:"TEST2"
    else messageBox ((TX_failed.count as string) + " of the " + (TX_nodes.count as string) + " furniture boxes failed a check and are on layer TX_Check_Failed (listed in the MAXScript Listener). The others were added and passed. Nothing else in this scene was changed.") title:"TEST2"
    true
)
-- After the build: every box takes the height of its kind (TX_furnHeights, read from the window) and stands on its kind's
-- base, or on top of the kind of support it was drawn on (the support's kind is none, or undefined, or empty: no support). A box
-- keeps the level it is on (its z minus its TX_base), so levels moved by "Update levels and heights" stay. A box that is not
-- a Box any more, or of an unknown kind, is left alone.
fn TX_furnApply =
(
    local n = 0
    local skipped = 0
    for o in objects where (getUserProp o "TX_furn") != undefined do
    (
        local ki = findItem TX_furnKeys ((getUserProp o "TX_furnKind") as string)
        if (classOf o) != Box or ki == 0 then skipped += 1
        else
        (
            local z0 = TX_furnZ0 ki (findItem TX_furnKeys ((getUserProp o "TX_furnOnKind") as string))
            o.pos.z = o.pos.z - (TX_furnNum (getUserProp o "TX_base")) + z0
            o.height = TX_furnHeights[ki]
            setUserProp o "TX_base" z0
            n += 1
        )
    )
    #(n, skipped)
)
fn TX_build =
(
    if TX_furnAddOnly then
    (
        -- "Furniture boxes only" has said what it did, or why it did nothing, in its own message: false = nothing more to report
        TX_furnAdd()
        return false
    )
    if objects.count > 0 then
    (
        messageBox "Open a NEW EMPTY scene first. Nothing in this scene has been changed." title:"TEST2"
        return false
    )
    units.systemType = #meters
    units.systemScale = 1.0
    units.displayType = #metric
    units.metricType = #meters
    TX_nodes = #()
    TX_failed = #()
    TX_makeMaterials()
    local t0 = timeStamp()
    TX_part #wall "TX_L1_Wall_001" #(#([(-0.9875),(-1.2750)],[(-0.9875),(-0.6750)],[1.0125,(-0.6750)],[1.0125,(-1.4750)],[1.1125,(-1.4750)],[1.1125,(-0.2750)],[2.7375,(-0.2750)],[2.7375,(-0.1750)],[1.0125,(-0.1750)],[1.0125,(-0.5750)],[(-0.9875),(-0.5750)],[(-0.9875),1.5000],[(-2.7375),1.5000],[(-2.7375),1.3000],[(-2.6375),1.3000],[(-2.6375),1.4000],[(-1.0875),1.4000],[(-1.0875),(-1.1750)],[(-2.6375),(-1.1750)],[(-2.6375),0.5000],[(-2.7375),0.5000],[(-2.7375),(-1.5000)],[(-2.6375),(-1.5000)],[(-2.6375),(-1.2750)])) 0.0000 3.0000 true 1 [159.9955,(-114.2990)] [157.2580,(-115.7990)] [162.7330,(-112.7990)]
    TX_part #wall "TX_L1_Wall_002" #(#([0.0170,0.0000],[(-0.1330),0.0000],[(-0.1330),0.1000],[(-0.3080),0.1000],[(-0.3080),(-0.1000)],[0.3080,(-0.1000)],[0.3080,0.0000],[0.1920,0.0000],[0.1920,0.1000],[0.0170,0.1000])) 0.0000 3.0000 true 1 [161.3160,(-112.8990)] [161.0080,(-112.9990)] [161.6240,(-112.7990)]
    TX_part #wall "TX_L1_Wall_003" #(#([(-0.2500),1.7125],[(-0.2500),(-1.7125)],[(-0.0350),(-1.7125)],[(-0.0350),(-0.2505)],[0.0350,(-0.2505)],[0.0350,(-1.7125)],[0.2500,(-1.7125)],[0.2500,(-1.2705)],[0.2380,(-1.2315)],[0.2500,(-1.1925)],[0.2500,1.3425],[0.2380,1.3815],[0.2500,1.4205],[0.2500,1.7125],[0.0350,1.7125],[0.0350,0.4495],[(-0.0350),0.4495],[(-0.0350),1.7125])) 0.0000 3.0000 true 1 [161.2580,(-110.0865)] [161.0080,(-111.7990)] [161.5080,(-108.3740)]
    TX_part #wall "TX_L1_Wall_004" #(#([0.4585,1.5250],[0.4785,1.5990],[0.3815,1.6250],[(-0.6565),1.6250],[(-0.6565),(-1.0250)],[(-0.5565),(-1.1250)],[(-0.5565),(-1.4200)],[(-0.7435),(-1.6080)],[(-0.7255),(-1.6250)],[(-0.5315),(-1.4310)],[(-0.5315),0.6000],[(-0.1315),0.6000],[(-0.1315),1.5000],[0.7365,1.5000],[0.7435,1.5280],[0.7195,1.5340],[0.7175,1.5250])) 0.0000 3.0000 true 1 [152.9145,(-107.8990)] [152.1710,(-109.5240)] [153.6580,(-106.2740)]
    TX_part #wall "TX_L1_Wall_005" #(#([0.8290,(-0.2125)],[0.0910,(-0.2125)],[(-0.8180),1.3625],[(-1.2080),1.1375],[(-1.2500),0.9805],[(-0.8600),1.2055],[(-0.0500),(-0.1975)],[(-0.2240),(-0.1975)],[(-0.2240),(-0.2125)],[(-0.2090),(-0.2125)],[(-0.2090),(-1.3625)],[(-0.0340),(-1.3625)],[(-0.0340),(-1.3125)],[0.1160,(-1.3125)],[0.1160,(-1.3625)],[0.2910,(-1.3625)],[0.2910,(-0.3375)],[1.1840,(-0.3375)],[1.2500,(-0.0895)],[1.2260,(-0.0825)],[1.1650,(-0.3125)],[0.9060,(-0.3125)],[0.9260,(-0.2385)])) 0.0000 3.0000 true 1 [161.2170,(-106.0615)] [159.9670,(-107.4240)] [162.4670,(-104.6990)]
    TX_part #wall "TX_L1_Wall_006" #(#([0.2250,0.0550],[0.2040,0.0610],[0.0200,(-0.0450)],[(-0.2210),0.0190],[(-0.2250),0.0050],[0.0220,(-0.0610)])) 0.0000 3.0000 true 1 [159.6970,(-105.1630)] [159.4720,(-105.2240)] [159.9220,(-105.1020)]
    TX_part #wall "TX_L1_Wall_007" #(#([0.0975,(-0.7250)],[(-0.8115),0.8500],[(-1.2015),0.6250],[(-1.2475),0.4540],[(-0.8575),0.6790],[0.0255,(-0.8500)],[0.5975,(-0.8500)],[0.5975,(-0.8400)],[1.1825,(-0.8400)],[1.2475,(-0.5990)],[1.2325,(-0.5950)],[1.1715,(-0.8250)],[0.9125,(-0.8250)],[0.9325,(-0.7510)],[0.8355,(-0.7250)])) 0.0000 3.0000 true 1 [156.8355,(-105.5490)] [155.5880,(-106.3990)] [158.0830,(-104.6990)]
    TX_part #wall "TX_L1_Wall_008" #(#([0.1860,0.0235],[0.1520,0.0325],[0.0620,(-0.0185)],[(-0.1790),0.0455],[(-0.1860),0.0215],[0.0660,(-0.0455)])) 0.0000 3.0000 true 1 [155.2800,(-105.1895)] [155.0940,(-105.2350)] [155.4660,(-105.1440)]
    TX_part #wall "TX_L1_Wall_009" #(#([(-8.0390),1.5310],[(-8.2330),1.7250],[(-8.2510),1.7080],[(-8.0640),1.5210],[(-8.0640),1.2260],[(-8.1640),1.1260],[(-8.1640),(-1.5240)],[3.9610,(-1.5240)],[3.9610,(-0.7240)],[4.9610,(-0.7240)],[4.9610,(-1.7250)],[5.2610,(-1.7250)],[5.2610,(-1.0740)],[6.2110,(-1.0740)],[6.2110,(-0.6240)],[8.0610,(-0.6240)],[8.0610,(-0.9240)],[8.2510,(-0.9240)],[8.2510,(-0.8240)],[8.1610,(-0.8240)],[8.1610,(-0.5240)],[6.1110,(-0.5240)],[6.1110,(-0.9740)],[5.2610,(-0.9740)],[5.2610,(-0.5240)],[3.7610,(-0.5240)],[3.7610,(-1.3240)],[1.0860,(-1.3240)],[1.0860,(-0.7240)],[2.9610,(-0.7240)],[2.9610,(-0.5240)],[0.5860,(-0.5240)],[0.5860,(-1.3990)],[(-3.0640),(-1.3990)],[(-3.0640),(-0.5240)],[(-3.1640),(-0.5240)],[(-3.1640),(-1.3990)],[(-7.6390),(-1.3990)],[(-7.6390),(-0.4990)],[(-8.0390),(-0.4990)])) 0.0000 3.0000 true 1 [160.4220,(-116.0500)] [152.1710,(-117.7750)] [168.6730,(-114.3250)]
    TX_part #wall "TX_L1_Wall_010" #(#([(-0.3350),0.3005],[(-0.3350),0.2005],[(-0.2500),0.2005],[(-0.2500),(-0.3995)],[(-0.1000),(-0.3995)],[(-0.1000),(-0.6005)],[0.1000,(-0.6005)],[0.1000,(-0.3995)],[0.2500,(-0.3995)],[0.2500,0.2005],[0.3350,0.2005],[0.3350,0.3005],[0.2500,0.3005],[0.2500,0.6005],[(-0.2500),0.6005],[(-0.2500),0.3005])) 0.0000 3.0000 true 1 [170.0080,(-117.1745)] [169.6730,(-117.7750)] [170.3430,(-116.5740)]
    TX_part #wall "TX_L1_Wall_011" #(#([(-1.0700),(-0.0250)],[(-1.0700),(-0.1250)],[(-0.8800),(-0.1250)],[(-0.8800),0.1750],[0.9700,0.1750],[0.9700,(-0.2750)],[1.0700,(-0.2750)],[1.0700,0.2750],[(-0.9800),0.2750],[(-0.9800),(-0.0250)])) 0.0000 3.0000 true 1 [172.4130,(-116.8490)] [171.3430,(-117.1240)] [173.4830,(-116.5740)]
    TX_part #wall "TX_L1_Wall_012" #(#([(-0.0710),0.3755],[(-0.0710),0.1255],[(-0.1210),0.1255],[(-0.1210),(-0.3755)],[(-0.0210),(-0.3755)],[(-0.0200),0.2755],[0.1210,0.2755],[0.1210,0.3755])) 0.0000 3.0000 true 1 [174.4540,(-117.3995)] [174.3330,(-117.7750)] [174.5750,(-117.0240)]
    TX_part #wall "TX_L1_Wall_013" #(#([2.5810,0.1875],[2.5810,(-0.1875)],[(-0.7190),(-0.1875)],[(-0.7190),0.2875],[(-2.7440),0.2875],[(-2.7440),(-0.1625)],[(-2.8190),(-0.1625)],[(-2.8190),(-0.2875)],[(-2.6190),(-0.2875)],[(-2.6190),0.1625],[(-0.8190),0.1625],[(-0.8190),(-0.2875)],[2.8190,(-0.2875)],[2.8190,(-0.1875)],[2.7310,(-0.1875)],[2.7310,0.1875])) 0.0000 3.0000 true 1 [167.3520,(-114.2865)] [164.5330,(-114.5740)] [170.1710,(-113.9990)]
    TX_part #wall "TX_L1_Wall_014" #(#([(-0.9015),(-0.4575)],[(-0.9885),(-0.4575)],[(-0.9885),0.5575],[(-1.0885),0.5575],[(-1.0885),(-0.4575)],[(-1.1885),(-0.4575)],[(-1.1885),(-0.5575)],[1.1885,(-0.5575)],[1.1885,(-0.0075)],[1.0885,(-0.0075)],[1.0885,(-0.1075)],[1.0735,(-0.1075)],[1.0735,(-0.4575)],[(-0.8015),(-0.4575)],[(-0.8015),0.5575],[(-0.9015),0.5575])) 0.0000 3.0000 true 1 [172.2945,(-114.0165)] [171.1060,(-114.5740)] [173.4830,(-113.4590)]
    TX_part #wall "TX_L1_Wall_015" #(#([1.3340,(-4.4625)],[1.4240,(-4.4625)],[1.4240,(-4.7125)],[1.6160,(-4.7125)],[1.6160,(-4.6125)],[1.4990,(-4.6125)],[1.4990,3.0375],[1.6160,3.0375],[1.6160,3.1375],[1.4740,3.1375],[0.5650,4.7125],[0.1750,4.4875],[0.1290,4.3165],[0.5190,4.5415],[1.3240,3.1465],[1.3240,(-1.5495)],[(-1.6160),(-1.5475)],[(-1.6160),(-1.6475)],[(-0.8660),(-1.6475)],[(-0.8660),(-3.0495)],[(-1.5660),(-3.0495)],[(-1.5660),(-3.1495)],[(-0.7660),(-3.1495)],[(-0.7660),(-1.6475)],[1.0840,(-1.6475)],[1.0840,(-1.7995)],[1.3340,(-1.7995)],[1.3340,(-2.3995)],[1.0840,(-2.3995)],[1.0840,(-2.4995)],[1.3340,(-2.4995)])) 0.0000 3.0000 true 1 [172.9590,(-109.4115)] [171.3430,(-114.1240)] [174.5750,(-104.6990)]
    TX_part #wall "TX_L1_Wall_016" #(#([0.2330,0.0575],[0.1990,0.0665],[0.0150,(-0.0395)],[(-0.2260),0.0245],[(-0.2330),0.0005],[0.0190,(-0.0665)])) 0.0000 3.0000 true 1 [172.8270,(-105.1685)] [172.5940,(-105.2350)] [173.0600,(-105.1020)]
    TX_part #wall "TX_L1_Wall_017" #(#([1.2100,(-1.3500)],[1.2100,(-1.3900)],[2.1730,(-1.3900)],[2.1730,(-1.4600)],[1.2100,(-1.4600)],[1.2100,(-1.5000)],[3.0200,(-1.5000)],[3.0200,(-4.0500)],[(-0.5270),(-4.0500)],[(-0.5270),(-4.0000)],[(-0.6770),(-4.0000)],[(-0.6770),(-4.0500)],[(-4.3290),(-4.0500)],[(-4.3290),(-4.1500)],[3.2200,(-4.1500)],[3.2200,(-0.4280)],[3.3950,(-0.4280)],[3.3950,1.5750],[3.3700,1.5750],[3.3700,1.8440],[3.4000,1.8490],[3.3700,1.8490],[3.3700,2.4500],[4.2630,2.4500],[4.3290,2.6980],[4.3050,2.7050],[4.2440,2.4750],[3.9850,2.4750],[4.0050,2.5490],[3.9080,2.5750],[3.1700,2.5750],[2.2610,4.1500],[1.8710,3.9250],[1.8250,3.7540],[2.2150,3.9790],[3.0120,2.6000],[2.8450,2.6000],[2.8450,1.5500],[3.0200,1.5500],[3.0200,0.1500],[1.4160,0.1500],[1.4160,0.0500],[3.0200,0.0500],[3.0200,(-1.3500)])) 0.0000 3.0000 true 1 [166.8880,(-108.8490)] [162.5590,(-112.9990)] [171.2170,(-104.6990)]
    TX_part #wall "TX_L1_Wall_018" #(#([0.2330,0.0575],[0.1990,0.0665],[0.0150,(-0.0395)],[(-0.2260),0.0245],[(-0.2330),0.0005],[0.0190,(-0.0665)])) 0.0000 3.0000 true 1 [168.4520,(-105.1685)] [168.2190,(-105.2350)] [168.6850,(-105.1020)]
    TX_part #wall "TX_L1_Wall_019" #(#([0.7530,1.9500],[0.0150,1.9500],[(-0.8940),3.5250],[(-1.2840),3.3000],[(-1.3300),3.1290],[(-0.9400),3.3540],[(-0.0570),1.8250],[0.5430,1.8250],[0.5430,(-3.5250)],[0.5830,(-3.5250)],[0.5830,(-2.1130)],[0.6530,(-2.1130)],[0.6530,(-3.5250)],[0.6930,(-3.5250)],[0.6930,(-2.1250)],[1.3300,(-2.1250)],[1.3300,(-1.9750)],[0.6930,(-1.9750)],[0.6930,1.8250],[1.1080,1.8250],[1.1740,2.0730],[1.1500,2.0800],[1.0890,1.8500],[0.8300,1.8500],[0.8500,1.9240])) 0.0000 3.0000 true 1 [165.6680,(-108.2240)] [164.3380,(-111.7490)] [166.9980,(-104.6990)]
    TX_part #wall "TX_L1_Wall_020" #(#([0.2330,0.0575],[0.1990,0.0665],[0.0150,(-0.0395)],[(-0.2260),0.0245],[(-0.2330),0.0005],[0.0190,(-0.0665)])) 0.0000 3.0000 true 1 [164.0770,(-105.1685)] [163.8440,(-105.2350)] [164.3100,(-105.1020)]
    TX_part #glass "TX_L1_Glass_001" #(#([(-0.5505),0.6205],[(-0.6205),0.5495],[0.5495,(-0.6205)],[0.6205,(-0.5505)])) 0.0000 3.0000 true 1 [151.7085,(-114.3035)] [151.0880,(-114.9240)] [152.3290,(-113.6830)]
    TX_part #glass "TX_L1_Glass_002" #(#([(-0.0460),1.7585],[(-0.0460),(-1.7585)],[0.0460,(-1.7585)],[0.0460,1.7585])) 0.0000 3.0000 true 1 [151.1120,(-111.9245)] [151.0660,(-113.6830)] [151.1580,(-110.1660)]
    TX_part #glass "TX_L1_Glass_003" #(#([(-0.6205),(-0.5500)],[(-0.5505),(-0.6210)],[0.6205,0.5500],[0.5495,0.6210])) 0.0000 3.0000 true 1 [151.7085,(-109.5450)] [151.0880,(-110.1660)] [152.3290,(-108.9240)]
    TX_part #glass "TX_L1_Glass_004" #(#([0.1285,0.3830],[0.0805,0.3960],[(-0.1285),(-0.3830)],[(-0.0805),(-0.3960)])) 0.0000 3.0000 true 1 [153.4245,(-105.8910)] [153.2960,(-106.2870)] [153.5530,(-105.4950)]
    TX_part #glass "TX_L1_Glass_005" #(#([0.1000,(-0.1005)],[0.1000,0.1005],[(-0.1000),0.1005],[(-0.1000),(-0.1005)])) 0.0000 3.0000 true 1 [161.1080,(-117.6745)] [161.0080,(-117.7750)] [161.2080,(-117.5740)]
    TX_part #lintel "TX_L1_Lintel_001_L1-001" #(#([0.8990,(-0.0500)],[0.8990,0.0500],[(-0.8990),0.0500],[(-0.8990),(-0.0500)])) 2.1000 3.0000 true 1 [163.6330,(-114.5240)] [162.7340,(-114.5740)] [164.5320,(-114.4740)]
    TX_part #lintel "TX_L1_Lintel_002_L1-002" #(#([(-0.0500),(-0.3990)],[0.0500,(-0.3990)],[0.0500,0.3990],[(-0.0500),0.3990])) 2.1000 3.0000 true 1 [157.3080,(-113.3990)] [157.2580,(-113.7980)] [157.3580,(-113.0000)]
    TX_part #lintel "TX_L1_Lintel_003_L1-003" #(#([(-0.0500),(-0.3865)],[0.0500,(-0.3865)],[0.0500,0.3865],[(-0.0500),0.3865])) 2.1000 3.0000 true 1 [157.3080,(-116.1865)] [157.2580,(-116.5730)] [157.3580,(-115.8000)]
    TX_part #lintel "TX_L1_Lintel_004_L1-005" #(#([0.4665,(-0.0500)],[0.4665,0.0500],[(-0.4665),0.0500],[(-0.4665),(-0.0500)])) 2.1000 3.0000 true 1 [162.0915,(-112.9490)] [161.6250,(-112.9990)] [162.5580,(-112.8990)]
    TX_part #lintel "TX_L1_Lintel_005_L1-007" #(#([0.4990,(-0.0500)],[0.4990,0.0500],[(-0.4990),0.0500],[(-0.4990),(-0.0500)])) 2.2500 3.0000 true 1 [169.1730,(-116.9240)] [168.6740,(-116.9740)] [169.6720,(-116.8740)]
    TX_part #lintel "TX_L1_Lintel_006_L1-008" #(#([0.4985,(-0.0500)],[0.4985,0.0500],[(-0.4985),0.0500],[(-0.4985),(-0.0500)])) 2.2500 3.0000 true 1 [170.8435,(-116.9240)] [170.3450,(-116.9740)] [171.3420,(-116.8740)]
    TX_part #lintel "TX_L1_Lintel_007_L1-009" #(#([0.4665,(-0.0500)],[0.4665,0.0500],[(-0.4665),0.0500],[(-0.4665),(-0.0500)])) 2.1000 3.0000 true 1 [170.6385,(-114.5240)] [170.1720,(-114.5740)] [171.1050,(-114.4740)]
    TX_part #lintel "TX_L1_Lintel_008_L1-010" #(#([(-0.0500),(-0.3990)],[0.0500,(-0.3990)],[0.0500,0.3990],[(-0.0500),0.3990])) 2.1000 3.0000 true 1 [161.0580,(-116.1740)] [161.0080,(-116.5730)] [161.1080,(-115.7750)]
    TX_part #lintel "TX_L1_Lintel_009_L1-013" #(#([0.0750,0.5490],[(-0.0750),0.5490],[(-0.0750),(-0.5490)],[0.0750,(-0.5490)])) 2.1000 3.0000 true 1 [170.0080,(-113.5490)] [169.9330,(-114.0980)] [170.0830,(-113.0000)]
    TX_part #lintel "TX_L1_Lintel_010_L1-015" #(#([(-0.5490),0.0200],[(-0.5490),(-0.0200)],[0.5490,(-0.0200)],[0.5490,0.0200])) 2.1000 3.0000 true 1 [167.5480,(-110.3290)] [166.9990,(-110.3490)] [168.0970,(-110.3090)]
    TX_part #lintel "TX_L1_Lintel_011_L1-016" #(#([(-0.0200),(-0.5490)],[0.0200,(-0.5490)],[0.0200,0.5490],[(-0.0200),0.5490])) 2.1000 3.0000 true 1 [166.3410,(-112.2990)] [166.3210,(-112.8480)] [166.3610,(-111.7500)]
    TX_part #lintel "TX_L1_Lintel_012_L1-017" #(#([0.4240,(-0.0500)],[0.4240,0.0500],[(-0.4240),0.0500],[(-0.4240),(-0.0500)])) 2.4000 3.0000 true 1 [166.1080,(-116.6240)] [165.6840,(-116.6740)] [166.5320,(-116.5740)]
    TX_part #lintel "TX_L1_Lintel_013_L1-018" #(#([(-0.8990),0.0500],[(-0.8990),(-0.0500)],[0.8990,(-0.0500)],[0.8990,0.0500])) 2.1000 3.0000 true 1 [165.6330,(-114.5240)] [164.7340,(-114.5740)] [166.5320,(-114.4740)]
    TX_part #lintel "TX_L1_Lintel_014_L1-019" #(#([0.4490,(-0.0500)],[0.4490,0.0500],[(-0.4490),0.0500],[(-0.4490),(-0.0500)])) 2.1000 3.0000 true 1 [173.9330,(-114.0740)] [173.4840,(-114.1240)] [174.3820,(-114.0240)]
    TX_part #lintel "TX_L1_Lintel_015_L1-020" #(#([0.4490,(-0.0500)],[0.4490,0.0500],[(-0.4490),0.0500],[(-0.4490),(-0.0500)])) 2.1000 3.0000 true 1 [173.9330,(-117.0740)] [173.4840,(-117.1240)] [174.3820,(-117.0240)]
    TX_part #lintel "TX_L1_Lintel_016_L1-021" #(#([(-0.3495),0.0500],[(-0.3495),(-0.0500)],[0.3495,(-0.0500)],[0.3495,0.0500])) 2.1000 3.0000 true 1 [171.8435,(-113.5090)] [171.4940,(-113.5590)] [172.1930,(-113.4590)]
    TX_part #lintel "TX_L1_Lintel_017_L1-022" #(#([(-0.0500),(-0.3495)],[0.0500,(-0.3495)],[0.0500,0.3495],[(-0.0500),0.3495])) 2.1600 3.0000 true 1 [168.3600,(-108.3485)] [168.3100,(-108.6980)] [168.4100,(-107.9990)]
    TX_part #lintel "TX_L1_Lintel_018_L1-023" #(#([0.0500,0.3495],[(-0.0500),0.3495],[(-0.0500),(-0.3495)],[0.0500,(-0.3495)])) 2.1600 3.0000 true 1 [168.3600,(-109.1495)] [168.3100,(-109.4990)] [168.4100,(-108.8000)]
    TX_part #glass "TX_L1_Glass_006_L1-024 pane" #(#([(-0.6085),(-0.3630)],[0.6185,0.3450],[0.6085,0.3630],[(-0.6185),(-0.3460)])) 0.0000 3.0000 true 1 [154.1905,(-105.1230)] [153.5720,(-105.4860)] [154.8090,(-104.7600)]
    TX_part #glass "TX_L1_Glass_007_L1-025 pane" #(#([0.3870,(-0.1140)],[0.3920,(-0.0950)],[(-0.3870),0.1140],[(-0.3920),0.0940])) 0.0000 3.0000 true 1 [155.2310,(-104.8680)] [154.8390,(-104.9820)] [155.6230,(-104.7540)]
    TX_part #glass "TX_L1_Glass_008_L1-026 pane" #(#([(-0.1140),(-0.3870)],[(-0.0950),(-0.3920)],[0.1140,0.3870],[0.0950,0.3920])) 0.0000 3.0000 true 1 [153.4490,(-105.8970)] [153.3350,(-106.2890)] [153.5630,(-105.5050)]
    TX_part #glass "TX_L1_Glass_009_L1-027 pane" #(#([0.6085,0.3630],[(-0.6185),(-0.3460)],[(-0.6085),(-0.3630)],[0.6185,0.3450])) 0.0000 3.0000 true 1 [158.5655,(-105.1230)] [157.9470,(-105.4860)] [159.1840,(-104.7600)]
    TX_part #glass "TX_L1_Glass_010_L1-028 pane" #(#([0.3870,(-0.1140)],[0.3920,(-0.0950)],[(-0.3870),0.1140],[(-0.3920),0.0940])) 0.0000 3.0000 true 1 [159.6060,(-104.8680)] [159.2140,(-104.9820)] [159.9980,(-104.7540)]
    TX_part #glass "TX_L1_Glass_011_L1-029 pane" #(#([(-0.1140),(-0.3870)],[(-0.0940),(-0.3920)],[0.1140,0.3870],[0.0950,0.3920])) 0.0000 3.0000 true 1 [157.8240,(-105.8970)] [157.7100,(-106.2890)] [157.9380,(-105.5050)]
    TX_part #glass "TX_L1_Glass_012_L1-030 pane" #(#([0.6085,0.3630],[(-0.6185),(-0.3460)],[(-0.6085),(-0.3630)],[0.6185,0.3450])) 0.0000 3.0000 true 1 [162.9405,(-105.1230)] [162.3220,(-105.4860)] [163.5590,(-104.7600)]
    TX_part #glass "TX_L1_Glass_013_L1-031 pane" #(#([0.3870,(-0.1140)],[0.3920,(-0.0950)],[(-0.3870),0.1140],[(-0.3920),0.0940])) 0.0000 3.0000 true 1 [163.9810,(-104.8680)] [163.5890,(-104.9820)] [164.3730,(-104.7540)]
    TX_part #glass "TX_L1_Glass_014_L1-032 pane" #(#([(-0.1140),(-0.3870)],[(-0.0940),(-0.3920)],[0.1140,0.3870],[0.0950,0.3920])) 0.0000 3.0000 true 1 [162.1990,(-105.8970)] [162.0850,(-106.2890)] [162.3130,(-105.5050)]
    TX_part #glass "TX_L1_Glass_015_L1-033 pane" #(#([0.6085,0.3630],[(-0.6185),(-0.3460)],[(-0.6085),(-0.3630)],[0.6185,0.3450])) 0.0000 3.0000 true 1 [167.3155,(-105.1230)] [166.6970,(-105.4860)] [167.9340,(-104.7600)]
    TX_part #glass "TX_L1_Glass_016_L1-034 pane" #(#([0.3870,(-0.1140)],[0.3920,(-0.0950)],[(-0.3870),0.1140],[(-0.3920),0.0940])) 0.0000 3.0000 true 1 [168.3560,(-104.8680)] [167.9640,(-104.9820)] [168.7480,(-104.7540)]
    TX_part #glass "TX_L1_Glass_017_L1-035 pane" #(#([(-0.1140),(-0.3870)],[(-0.0940),(-0.3920)],[0.1140,0.3870],[0.0950,0.3920])) 0.0000 3.0000 true 1 [166.5740,(-105.8970)] [166.4600,(-106.2890)] [166.6880,(-105.5050)]
    TX_part #glass "TX_L1_Glass_018_L1-036 pane" #(#([0.6085,0.3630],[(-0.6185),(-0.3460)],[(-0.6085),(-0.3630)],[0.6185,0.3450])) 0.0000 3.0000 true 1 [171.6905,(-105.1230)] [171.0720,(-105.4860)] [172.3090,(-104.7600)]
    TX_part #glass "TX_L1_Glass_019_L1-037 pane" #(#([0.3870,(-0.1140)],[0.3920,(-0.0950)],[(-0.3870),0.1140],[(-0.3920),0.0940])) 0.0000 3.0000 true 1 [172.7310,(-104.8680)] [172.3390,(-104.9820)] [173.1230,(-104.7540)]
    TX_part #glass "TX_L1_Glass_020_L1-038 pane" #(#([(-0.1140),(-0.3870)],[(-0.0940),(-0.3920)],[0.1140,0.3870],[0.0950,0.3920])) 0.0000 3.0000 true 1 [170.9490,(-105.8970)] [170.8350,(-106.2890)] [171.0630,(-105.5050)]
    TX_part #single "TX_L1_Single_001" #(#([0.0300,(-0.1165)],[0.0300,0.1165],[(-0.0300),0.1165],[(-0.0300),(-0.1165)])) 0.0000 1.0000 false 1 [170.2830,(-107.1375)] [170.2530,(-107.2540)] [170.3130,(-107.0210)]
    TX_part #single "TX_L1_Single_002" #(#([0.0300,(-0.2805)],[0.0300,0.2805],[(-0.0300),0.2805],[(-0.0300),(-0.2805)])) 0.0000 1.0000 false 1 [170.2830,(-106.6995)] [170.2530,(-106.9800)] [170.3130,(-106.4190)]
    TX_part #slab "TX_L1_Slab_001" #(#([(-10.5980),(-3.7310)],[(-10.5880),(-6.4040)],[(-1.8490),(-6.4040)],[(-1.8490),(-6.5950)],[(-1.5690),(-6.5950)],[(-1.5690),(-6.4040)],[1.5960,(-6.4040)],[1.6060,(-5.6040)],[2.5260,(-5.6040)],[2.5260,(-6.5950)],[2.9060,(-6.5950)],[2.9060,(-5.9540)],[3.8460,(-5.9540)],[3.8560,(-5.5040)],[5.6270,(-5.5040)],[5.6370,(-5.8040)],[6.9010,(-5.8140)],[6.9010,(-6.3930)],[7.0510,(-6.4030)],[7.0510,(-6.5950)],[7.3310,(-6.5950)],[7.3310,(-6.4030)],[7.4810,(-6.3930)],[7.4810,(-5.8140)],[8.7460,(-5.8040)],[8.7560,(-5.5040)],[10.5270,(-5.5040)],[10.5370,(-5.9540)],[11.4760,(-5.9640)],[11.4760,(-6.5950)],[11.6560,(-6.5950)],[11.6560,(-5.9540)],[11.7880,(-5.9540)],[11.7880,(-5.7740)],[11.5960,(-5.7740)],[11.5960,(-5.3350)],[11.4400,(-5.1200)],[11.3160,(-4.8600)],[11.2460,(-4.5800)],[11.2320,(-4.2930)],[11.3170,(-3.8690)],[11.4400,(-3.6090)],[11.5960,(-3.3940)],[11.5960,(-2.9540)],[11.7880,(-2.9540)],[11.7880,(-2.7740)],[11.6810,(-2.7740)],[11.6810,4.7960],[11.7880,4.7960],[11.7880,4.9760],[11.6390,4.9760],[10.7130,6.5600],[10.3130,6.3300],[9.4900,6.5490],[8.1650,5.7830],[7.9470,4.9760],[7.2640,4.9760],[6.3380,6.5600],[5.9380,6.3300],[5.1150,6.5490],[3.7900,5.7830],[3.5720,4.9760],[2.8890,4.9760],[1.9630,6.5600],[1.5630,6.3300],[0.7400,6.5490],[(-0.5850),5.7830],[(-0.8030),4.9760],[(-1.4850),4.9760],[(-2.3980),6.5560],[(-2.8120),6.3290],[(-3.6320),6.5490],[(-4.9600),5.7830],[(-5.1780),4.9760],[(-5.8600),4.9760],[(-6.7730),6.5560],[(-7.1140),6.3710],[(-7.9490),6.5950],[(-9.3350),5.7830],[(-9.5520),4.9750],[(-10.5990),4.9650],[(-10.5990),2.3020],[(-11.7880),1.1120],[(-11.7810),(-2.5340)])) (-0.2500) 0.0000 false 1 [162.8170,(-111.2100)] [151.0290,(-117.8050)] [174.6050,(-104.6150)]
    TX_part #ceiling "TX_L1_Ceiling_001_ceiling" #(#([(-10.5690),(-3.7175)],[(-10.5690),(-6.3625)],[(-10.5590),(-6.3625)],[(-10.5590),(-6.3725)],[(-1.8190),(-6.3725)],[(-1.8190),(-6.5635)],[(-1.5990),(-6.5635)],[(-1.5990),(-6.3725)],[1.5660,(-6.3725)],[1.5660,(-6.3625)],[1.5760,(-6.3625)],[1.5760,(-5.5725)],[2.5560,(-5.5725)],[2.5560,(-6.5635)],[2.8760,(-6.5635)],[2.8760,(-5.9225)],[3.8160,(-5.9225)],[3.8160,(-5.9125)],[3.8260,(-5.9125)],[3.8260,(-5.4725)],[5.6560,(-5.4725)],[5.6560,(-5.7625)],[5.6660,(-5.7625)],[5.6660,(-5.7725)],[5.8560,(-5.7725)],[5.8560,(-5.7825)],[6.9310,(-5.7825)],[6.9310,(-6.3625)],[6.9410,(-6.3625)],[6.9410,(-6.3725)],[7.0810,(-6.3725)],[7.0810,(-6.5635)],[7.3010,(-6.5635)],[7.3010,(-6.3725)],[7.4410,(-6.3725)],[7.4410,(-6.3625)],[7.4510,(-6.3625)],[7.4510,(-5.7825)],[8.5260,(-5.7825)],[8.5260,(-5.7725)],[8.7160,(-5.7725)],[8.7160,(-5.7625)],[8.7260,(-5.7625)],[8.7260,(-5.4725)],[10.5560,(-5.4725)],[10.5560,(-5.9125)],[10.5660,(-5.9125)],[10.5660,(-5.9225)],[10.6660,(-5.9225)],[10.6660,(-5.9325)],[11.5060,(-5.9325)],[11.5060,(-6.5635)],[11.6260,(-6.5635)],[11.6260,(-5.9225)],[11.7580,(-5.9225)],[11.7580,(-5.8025)],[11.5660,(-5.8025)],[11.5660,(-5.3425)],[10.6660,(-5.3425)],[10.6660,(-5.3525)],[8.6160,(-5.3525)],[8.6160,(-5.3625)],[8.6060,(-5.3625)],[8.6060,(-5.6425)],[7.4510,(-5.6425)],[7.4510,(-5.3625)],[7.4410,(-5.3625)],[7.4410,(-5.3525)],[7.2010,(-5.3525)],[7.2010,(-3.4115)],[7.2210,(-3.3625)],[7.3540,(-3.3625)],[7.3540,(-3.3825)],[8.2890,(-3.3825)],[8.2890,(-3.3725)],[10.6660,(-3.3725)],[10.6660,(-3.3825)],[11.5660,(-3.3825)],[11.5660,(-2.9225)],[11.7580,(-2.9225)],[11.7580,(-2.8025)],[11.6510,(-2.8025)],[11.6510,4.8275],[11.7580,4.8275],[11.7580,4.9475],[11.6220,4.9475],[10.7160,6.5175],[10.7070,6.5125],[10.7020,6.5205],[10.3170,6.2985],[9.4940,6.5175],[8.1900,5.7645],[7.9700,4.9475],[7.2470,4.9475],[6.3410,6.5175],[6.3320,6.5125],[6.3270,6.5205],[5.9420,6.2985],[5.1190,6.5175],[3.8150,5.7645],[3.5950,4.9475],[2.8720,4.9475],[1.9660,6.5175],[1.9570,6.5125],[1.9520,6.5205],[1.5670,6.2985],[0.7440,6.5175],[(-0.5600),5.7645],[(-0.7800),4.9475],[(-1.5030),4.9475],[(-2.4090),6.5175],[(-2.4180),6.5125],[(-2.4230),6.5205],[(-2.8080),6.2985],[(-3.6270),6.5185],[(-4.9350),5.7645],[(-5.1550),4.9475],[(-5.8780),4.9475],[(-6.7840),6.5175],[(-6.7930),6.5125],[(-6.7980),6.5205],[(-7.1110),6.3405],[(-7.9440),6.5635],[(-7.9480),6.5495],[(-9.3100),5.7645],[(-9.5290),4.9475],[(-10.5590),4.9475],[(-10.5590),4.9375],[(-10.5690),4.9375],[(-10.5690),2.2915],[(-11.7580),1.1015],[(-11.7510),1.0945],[(-11.7510),(-2.5205)],[(-11.7580),(-2.5275)])) 2.6800 2.7000 false 1 [162.8170,(-111.2115)] [151.0590,(-117.7750)] [174.5750,(-104.6480)]
    for f in TX_floorNames do
    (
        local ly = LayerManager.getLayerFromName ("TX_" + f + "_Ceilings")
        if ly != undefined do ly.isHidden = true
    )
    TX_lines "TX_L1_Stairs" #(#([0.7700,(-0.1005)],[0.7700,0.1005]),#([(-0.7700),(-0.1005)],[(-0.7700),0.1005]),#([(-0.5500),(-0.1005)],[(-0.5500),0.1005]),#([(-0.3300),(-0.1005)],[(-0.3300),0.1005]),#([(-0.1100),(-0.1005)],[(-0.1100),0.1005]),#([0.1100,(-0.1005)],[0.1100,0.1005]),#([0.3300,(-0.1005)],[0.3300,0.1005]),#([0.5500,(-0.1005)],[0.5500,0.1005])) 1 [163.0130,(-117.6745)] "Stairs"
    TX_lines "TX_L1_StairsAbove" #(#([(-0.0470),0.1005],[0.0470,(-0.1005)])) 1 [162.2900,(-117.6745)] "StairsAbove"
    TX_room "PRESIDENTIAL SUITE" [147.4750,(-120.5010)] 1
    TX_room "Option 3" [173.9870,(-120.5010)] 1
    TX_room "BEDROOM 2" [171.5090,(-108.4700)] 1
    TX_room "MASTER BEDROOM" [162.1820,(-112.1120)] 1
    TX_room "MASTER BATHROOM" [166.5450,(-106.5210)] 1
    TX_room "LIVING AREA" [158.1240,(-107.8410)] 1
    TX_room "WORKING AREA" [153.3200,(-107.8410)] 1
    TX_room "DINING AREA" [154.6250,(-111.8470)] 1
    TX_room "BAR" [154.7260,(-116.0160)] 1
    TX_room "FOYER" [163.1310,(-113.1730)] 1
    TX_room "CL." [154.3960,(-109.4470)] 1
    TX_room "POWDER ROOM" [155.4300,(-113.7840)] 1
    TX_room "BOH." [158.8140,(-116.0160)] 1
    TX_room "WALK-IN CLOSET" [166.6260,(-111.4180)] 1
    if TX_furnWant do TX_furnRun()
    local origin = point name:"TX_ORIGIN_DWG" size:1.0 pos:[0.0 - TX_shift.x, 0.0 - TX_shift.y, 0.0]
    origin.isHidden = true
    origin.ignoreExtents = true
    (TX_layer "TX_Datums").addNode origin
    setUserProp origin "Source" "Pres-3.dwg, converted with LibreDWG 0.14; drawing units mm, model in metres"
    setUserProp origin "Levels" ("floor levels " + (TX_levels as string) + " m, wall heights " + (TX_heights as string) + " m")
    setUserProp origin "Built" "by the walkthrough app, 24 Nov 2026 (model data ea05083aa3bb)"
    viewport.setType #view_iso_user
    select TX_nodes
    max zoomext sel all
    clearSelection()
    redrawViews()
    format "TX BUILD COMPLETE: % objects in % s, % failed checks\n" TX_nodes.count ((timeStamp() - t0) / 1000.0) TX_failed.count
    for f in TX_failed do format "  check failed: %\n" f
    true
)
try (destroyDialog TX_UI) catch ()
rollout TX_UI "TEST2" width:340
(
    label info "Open a new empty scene before Build." align:#left
    label units1 "Build sets System Units to metres." align:#left
    checkbox dwg "At the drawing's own coordinates" checked:true tooltip:"Untick to centre the model on the origin"
    spinner lv1 "Level 1 floor level (m):" range:[-50, 500, 0.00] type:#float fieldwidth:60
    spinner ht1 "Level 1 wall height (m):" range:[2.2, 15, 3.00] type:#float fieldwidth:60
    group "Furniture boxes (heights in mm)"
    (
        checkbox fb "Build furniture boxes" checked:true
        checkbox fo "Furniture boxes only" checked:false tooltip:"Add only the boxes to the scene already built from this model: no structure, and the empty-scene check is skipped"
        label fol "(add to the scene already built from this model)" align:#left
        spinner fh1 "TV / wall screen:" across:2 range:[10, 5000, 600] type:#integer fieldwidth:40
        spinner fh2 "Curtain:" range:[10, 5000, 2400] type:#integer fieldwidth:40
        spinner fh3 "Lamp:" across:2 range:[10, 5000, 500] type:#integer fieldwidth:40
        spinner fh4 "Sanitary fitting:" range:[10, 5000, 850] type:#integer fieldwidth:40
        spinner fh5 "Appliance:" across:2 range:[10, 5000, 900] type:#integer fieldwidth:40
        spinner fh6 "Bed:" range:[10, 5000, 500] type:#integer fieldwidth:40
        spinner fh7 "Chair / stool:" across:2 range:[10, 5000, 450] type:#integer fieldwidth:40
        spinner fh8 "Sofa / armchair:" range:[10, 5000, 800] type:#integer fieldwidth:40
        spinner fh9 "Table / desk:" across:2 range:[10, 5000, 750] type:#integer fieldwidth:40
        spinner fh10 "Coffee table:" range:[10, 5000, 450] type:#integer fieldwidth:40
        spinner fh11 "Cabinet:" across:2 range:[10, 5000, 900] type:#integer fieldwidth:40
        spinner fh12 "Other furniture:" range:[10, 5000, 750] type:#integer fieldwidth:40
    )
    checkbox cm "Collapse to Editable Mesh (no live modifiers)" checked:false
    button build "BUILD THE MODEL" width:310 height:32
    label note1 "Parts stay live: spline + Extrude (mesh) + Smooth." align:#left
    label note2 "Ceilings are on hidden layers TX_<level>_Ceilings:" align:#left
    label note3 "switch them on for interior views." align:#left
    group "After the build"
    (
        button upd "Update levels and heights" width:300
        button col "Collapse all now (Editable Mesh)" width:300
        button fap "Apply furniture heights" width:300
    )
    on build pressed do
    (
        TX_levels = #(lv1.value)
        TX_heights = #(ht1.value)
        TX_collapse = cm.checked
        TX_shift = if dwg.checked then [0.0, 0.0] else [162.8170, (-111.2100)]
        TX_furnHeights = #((fh1.value / 1000.0),(fh2.value / 1000.0),(fh3.value / 1000.0),(fh4.value / 1000.0),(fh5.value / 1000.0),(fh6.value / 1000.0),(fh7.value / 1000.0),(fh8.value / 1000.0),(fh9.value / 1000.0),(fh10.value / 1000.0),(fh11.value / 1000.0),(fh12.value / 1000.0))
        TX_furnWant = fb.checked
        TX_furnAddOnly = fo.checked
        try
        (
            if TX_build() do
            (
                if TX_failed.count == 0 then messageBox ("Built " + (TX_nodes.count as string) + " objects. Every part passed the closed-solid, height and position checks. Save As to keep your .max file.") title:"TEST2"
                else messageBox ((TX_failed.count as string) + " part(s) failed a check and are on layer TX_Check_Failed (listed in the MAXScript Listener). Everything else was built.") title:"TEST2"
            )
        )
        catch (messageBox (getCurrentException()) title:"Build stopped")
    )
    on upd pressed do
    (
        local r = TX_updateLevels #(lv1.value) #(ht1.value)
        messageBox ("Every part moved to its level; " + (r[1] as string) + " parts set to their level's wall height." + (if r[2] > 0 then ("\n" + (r[2] as string) + " were collapsed already and kept their height.") else "")) title:"TEST2"
    )
    on col pressed do
    (
        local n = TX_collapseAll()
        messageBox ((n as string) + " parts collapsed to Editable Mesh.") title:"TEST2"
    )
    on fap pressed do
    (
        TX_furnHeights = #((fh1.value / 1000.0),(fh2.value / 1000.0),(fh3.value / 1000.0),(fh4.value / 1000.0),(fh5.value / 1000.0),(fh6.value / 1000.0),(fh7.value / 1000.0),(fh8.value / 1000.0),(fh9.value / 1000.0),(fh10.value / 1000.0),(fh11.value / 1000.0),(fh12.value / 1000.0))
        local r = TX_furnApply()
        messageBox ((r[1] as string) + " furniture boxes set to the heights in the window and stood on their floor or support." + (if r[2] > 0 then ("\n" + (r[2] as string) + " were left alone (not a Box any more, or a kind this script does not know).") else "")) title:"TEST2"
    )
)
createDialog TX_UI
