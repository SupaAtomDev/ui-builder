// 从当前 fork 提取可移植的编辑器子集。上游改变导出时显式停止。
import {readFileSync, writeFileSync, mkdirSync} from "node:fs";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const target = resolve(process.argv[2]);
mkdirSync(target, {recursive: true});
function read(file) {
	return readFileSync(join(root, file), "utf8");
}
function write(file, source) {
	writeFileSync(
		join(target, file),
		source.replace(/[ \t]+$/gm, "").trimEnd() + "\n",
	);
}
const lib = "lib/ui-builder/";
const ui = "components/ui/ui-builder/internal/";
function section(file, start, end) {
	const source = read(file);
	const from = source.indexOf(start);
	const to = end ? source.indexOf(end, from + start.length) : source.length;
	if (from < 0 || to < 0) throw Error("Check upstream " + file + " " + start);
	return source.slice(from, to);
}
write("LICENSE", read("LICENSE"));
write("utils.ts", read("lib/utils.ts"));
for (const name of [
	"button",
	"input",
	"ui-builder/internal/components/name-edit",
	"ui-builder/internal/dnd/draggable-new-component",
	"ui-builder/internal/dnd/drag-handle",
]) {
	let source = read("components/ui/" + name + ".tsx")
		.replaceAll("@/lib/utils", "./utils")
		.replaceAll("@/components/ui/", "./");
	if (name.endsWith("drag-handle"))
		source = source
			.replace(/^import .*useComponentDragContext.*$/m, "")
			.replace(
				section(
					ui + "dnd/drag-handle.tsx",
					"  const { setDragging }",
					"  const style =",
				),
				"",
			)
			.replace("id: layerId,", "id: 'handle:'+className+':'+layerId,")
			.replace(
				"ref={setNodeRef}",
				"ref={setNodeRef} aria-label={'Drag '+layerType}",
			);
	write(name.split("/").at(-1) + ".tsx", source);
}
write("use-dnd-sensors.ts", read(lib + "hooks/use-dnd-sensors.ts"));
write("shortcut-registry.ts", read(lib + "shortcuts/shortcut-registry.ts"));
const keyboard = "hooks/use-keyboard-shortcuts.tsx";
write(
	"use-keyboard-shortcuts.ts",
	section(keyboard, "import { useEffect }", "      combinations.forEach") +
		`      if (event.isComposing || (event.key !== "Escape" && (event.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable]"))) return;
` +
		section(keyboard, "      combinations.forEach"),
);
// 通过参数接入宿主文档，滚动由 dnd-kit 负责。
const dnd = lib + "hooks/use-dnd-event-handlers.ts";
write(
	"use-dnd-event-handlers.ts",
	section(dnd, "import { useCallback }", "import { useLayerStore }") +
		`import {findAllParentLayersRecursive, type ComponentLayer} from "./layer-utils.ts";
interface UseDndEventHandlersProps {
  pages: ComponentLayer[];
  moveLayer: (id: string, parent: string, position: number) => void;
  addComponentLayer: (component: string, parent: string, position: number) => void;
  stopAutoScroll?: () => void;
` +
		section(
			dnd,
			"  setActiveLayerId:",
			"  const moveLayer = useLayerStore",
		).replace(
			"  stopAutoScroll,",
			"  pages, moveLayer, addComponentLayer, stopAutoScroll,",
		) +
		section(dnd, "  // Helper function to check").replaceAll(
			"stopAutoScroll();",
			"stopAutoScroll?.();",
		),
);
const schema = lib + "store/schema-utils.ts";
write(
	"schema-utils.ts",
	section(schema, "import { z }", "/**\n * Patches") +
		section(
			schema,
			"export function addDefaultValues",
			"/**\n * Checks if a component",
		),
);
const fields = lib + "store/editor-utils.ts";
write(
	"editor-utils.ts",
	`import type { ComponentLayer, ComponentRegistry } from './layer-utils.ts'
type FieldConfigItem = string
` + section(fields, "// Cache for", "//Checking of component"),
);
const layers = lib + "store/layer-utils.ts";
const store = lib + "store/layer-store.ts";
write(
	"layer-utils.ts",
	`import {getDefaultProps} from "./schema-utils.ts"
import type {ZodObject} from "zod"
export type ComponentLayer = {id:string,type:string,name?:string,props:Record<string,unknown>,children?:ComponentLayer[]}
export type ComponentRegistry = Record<string,{schema:ZodObject,defaultChildren?:ComponentLayer[],fieldOverrides?:Record<string,(layer:ComponentLayer)=>string>}>
` +
		section(layers, "export const visitLayer", "export const countLayers") +
		section(
			layers,
			"export const addLayer",
			"export const findLayerRecursive",
		) +
		section(
			layers,
			"export const findLayerRecursive",
			"export function migrateV1",
		) +
		section(
			layers,
			"export const createComponentLayer",
			"  // Apply default variable bindings",
		) +
		`
  return newLayer
}
` +
		section(
			layers,
			"export const moveLayer",
			"/**\n * Checks if a layer can accept",
		) +
		`
export function updateLayer(page:ComponentLayer,layerId:string,newProps:ComponentLayer['props'],layerRest?:Partial<Omit<ComponentLayer,'props'>>) {
` +
		section(
			store,
			"        const visitor = (layer: ComponentLayer)",
			"        // Apply the visitor",
		) +
		`  return visitLayer(page,null,visitor)
}
`,
);
const panel = ui + "editor-panel.tsx";
write(
	"editor-panel.jsx",
	`import React, {useMemo,useRef,useLayoutEffect} from "react"
import {TransformWrapper,TransformComponent} from "react-zoom-pan-pinch"
const WRAPPER_STYLE={width:"100%",height:"100%"}
const doubleClickConfig={disabled:true}
const wheelConfig={disabled:true}
export function EditorPanel({pageTypeRenderer,width,scale,dragging,pan,viewport}){
const transform=useRef(null)
const x=Math.max(0,(viewport-width*scale)/2)
useLayoutEffect(()=>{transform.current?.setTransform(x,24,scale,0)},[scale,x,width])
const panningConfig = useMemo(() => ({
disabled: dragging || !pan
}), [dragging,pan])
const renderer=pageTypeRenderer.renderEditorCanvas()
return (
` +
		section(panel, "      <TransformWrapper", "        <ZoomControls")
			.replace("initialScale={0.8}", "ref={transform} initialScale={scale}")
			.replace("initialPositionX={-30}", "initialPositionX={x}")
			.replace("initialPositionY={-30}", "initialPositionY={24}")
			.replace(
				"wheel={wheelConfig}",
				"wheel={wheelConfig} pinch={{disabled:true}}",
			) +
		`
<TransformComponent wrapperStyle={WRAPPER_STYLE} contentStyle={{width}}>
<div className="paper" style={{width}}>{renderer}</div>
</TransformComponent>
</TransformWrapper>)
}`,
);
const drop = ui + "dnd/drop-zone.tsx";
write(
	"drop-zone.jsx",
	`import {useDroppable} from "@dnd-kit/core"
export function DropZone({parentId,position,isDropValid,zone,children}){
` +
		section(
			drop,
			"  const {\n    isOver,",
			"  // Determine background",
		).replace("id: `", "id: zone+`") +
		`
return <div ref={setNodeRef} className={"drop "+zone+(isOver?" over":"")} data-drop-valid={isDropValid}>{children}</div>
}`,
);
const row = ui + "components/tree-row-node.tsx";
write(
	"tree-row-node.jsx",
	`import {useCallback,useState} from "react"
import {ChevronDown,ChevronRight,Pencil} from "lucide-react"
import {NameEdit} from "./name-edit.tsx"
import {DragHandle} from "./drag-handle.tsx"
export function TreeRowNode({node,level,selectedLayerId,selectLayer,updateLayer,children,actions}){
const {id}=node
const [open,setOpen]=useState(true)
const onToggle=useCallback((id,v)=>setOpen(v),[])
` +
		section(row, "  const [isRenaming", "  const canRenderAddChild")
			.replace(/  const \[popoverOrMenuOpen.*\n/, "")
			.replaceAll(": string", "") +
		`
return <>
<div className={"row"+(node.id===selectedLayerId?" active":"")} style={{paddingLeft:level*12}}>
{node.children?.length?<button aria-label={open?"Collapse":"Expand"} onClick={handleOpen}>{open?<ChevronDown/>:<ChevronRight/>}</button>:<span className="indent"/>}
{level>0&&<DragHandle layerId={id} layerType={node.name} className="tree-grip"/>}
{isRenaming?<NameEdit initialName={node.name} onSave={handleSaveRename} onCancel={handleCancelRename}/>:<>
<button className="rowTitle" onClick={handleSelect} onDoubleClick={handleRenameClick}>{node.name}</button>
<button title="Rename" aria-label="Rename" onClick={handleRenameClick}><Pencil/></button></>}
</div>{node.id===selectedLayerId&&actions}{open&&children}</>
}`,
);
