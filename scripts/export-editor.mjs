// 通过 TypeScript 语法树选择声明，避免绑定上游注释和行号。
import {createRequire} from "node:module";
import {readFileSync, writeFileSync, mkdirSync} from "node:fs";
import {join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const target = resolve(process.argv[2]);
const ts = createRequire(resolve(process.argv[3] ?? root, "package.json"))(
	"typescript",
);
const files = new Map();
function read(file) {
	return readFileSync(join(root, file), "utf8");
}
function write(file, source) {
	files.set(file, source.replace(/[ \t]+$/gm, "").trimEnd() + "\n");
}
const lib = "lib/ui-builder/";
const ui = "components/ui/ui-builder/internal/";
function parse(file) {
	const source = ts.createSourceFile(
		file,
		read(file),
		ts.ScriptTarget.Latest,
		true,
	);
	if (source.parseDiagnostics.length) throw Error("无法解析 " + file);
	return source;
}
function find(root, test, name) {
	const matches = [];
	function visit(node) {
		if (test(node)) matches.push(node);
		else ts.forEachChild(node, visit);
	}
	visit(root);
	if (matches.length !== 1)
		throw Error(root.getSourceFile().fileName + " 中需要唯一的 " + name);
	return matches[0];
}
function declaration(root, name) {
	return find(
		root,
		(node) => {
			if (
				ts.isFunctionDeclaration(node) ||
				ts.isInterfaceDeclaration(node) ||
				ts.isTypeAliasDeclaration(node)
			)
				return node.name?.text === name;
			if (!ts.isVariableStatement(node)) return false;
			const binding = node.declarationList.declarations[0].name;
			return ts.isIdentifier(binding)
				? binding.text === name
				: binding.elements.some((item) => item.name?.text === name);
		},
		name,
	);
}
function select(file, ...names) {
	const source = parse(file);
	return (
		names.map((name) => declaration(source, name).getText()).join("\n") + "\n"
	);
}
// 宿主需要重定向的单个节点。上游重命名或重复时停止导出。
function edit(source, changes) {
	let text = source.getFullText();
	for (const [node, value] of changes.sort(
		([a], [b]) => b.getStart() - a.getStart(),
	)) {
		text = text.slice(0, node.getStart()) + value + text.slice(node.end);
	}
	return text;
}
write("LICENSE", read("LICENSE"));
write("utils.ts", read("lib/utils.ts"));
// 使用图表容器，提示框和图例使用 Recharts 当前公开接口。
write(
	"chart.tsx",
	[
		'import * as React from "react"',
		'import * as RechartsPrimitive from "recharts"',
		'import {cn} from "./utils"',
		select(
			"components/ui/chart.tsx",
			"THEMES",
			"ChartConfig",
			"ChartContextProps",
			"ChartContext",
			"ChartContainer",
			"ChartStyle",
		),
		"export { ChartContainer }",
	].join("\n"),
);
// 页面侧栏只使用导航子组件，避免挂载应用级快捷键和持久化逻辑。
const navigation = [
	"SidebarGroup",
	"SidebarGroupLabel",
	"SidebarMenu",
	"SidebarMenuItem",
];
write(
	"sidebar.tsx",
	[
		'import * as React from "react"',
		'import { Slot } from "@radix-ui/react-slot"',
		'import { cn } from "./utils"',
		select("components/ui/sidebar.tsx", ...navigation),
		"export { " + navigation.join(", ") + " }",
	].join("\n"),
);
for (const name of [
	"aspect-ratio",
	"breadcrumb",
	"calendar",
	"date-picker",
	"empty",
	"item",
	"kbd",
	"popover",
	"separator",
	"button",
	"input",
	"ui-builder/internal/components/name-edit",
	"ui-builder/internal/dnd/draggable-new-component",
	"ui-builder/internal/dnd/drag-handle",
]) {
	const file = parse("components/ui/" + name + ".tsx");
	const changes = [];
	for (const stmt of file.statements) {
		if (!ts.isImportDeclaration(stmt)) continue;
		const path = stmt.moduleSpecifier.text;
		if (path === "@/lib/ui-builder/context/dnd-context")
			changes.push([stmt, ""]);
		else if (path === "@/lib/utils" || path.startsWith("@/components/ui/"))
			changes.push([
				stmt.moduleSpecifier,
				JSON.stringify("./" + path.split("/").at(-1)),
			]);
	}
	if (name.endsWith("drag-handle")) {
		const effect = find(
			file,
			(n) =>
				ts.isExpressionStatement(n) &&
				ts.isCallExpression(n.expression) &&
				n.expression.expression.getText() === "React.useEffect",
			"拖放副作用",
		);
		const key = find(
			file,
			(n) => ts.isPropertyAssignment(n) && n.name.getText() === "id",
			"拖放 ID",
		);
		const ref = find(
			file,
			(n) => ts.isJsxAttribute(n) && n.name.text === "ref",
			"拖放引用",
		);
		changes.push(
			[declaration(file, "setDragging"), ""],
			[effect, ""],
			[key.initializer, "'handle:'+className+':'+layerId"],
			[ref, ref.getText() + " aria-label={'Drag '+layerType}"],
		);
	}
	write(name.split("/").at(-1) + ".tsx", edit(file, changes));
}
write("use-dnd-sensors.ts", read(lib + "hooks/use-dnd-sensors.ts"));
write("shortcut-registry.ts", read(lib + "shortcuts/shortcut-registry.ts"));
const keyboard = parse("hooks/use-keyboard-shortcuts.tsx");
const callback = declaration(keyboard, "handleKeyDown").declarationList
	.declarations[0].initializer;
const start = callback.body.statements[0];
write(
	"use-keyboard-shortcuts.ts",
	edit(keyboard, [
		[
			start,
			`if (event.isComposing || (event.key !== "Escape" && (event.target as HTMLElement)?.closest?.("input,textarea,select,[contenteditable]"))) return;
      ${start.getText()}`,
		],
	]),
);

const dnd = lib + "hooks/use-dnd-event-handlers.ts";
write(
	"use-dnd-event-handlers.ts",
	`import { useCallback } from 'react';
import type { DragStartEvent, DragEndEvent } from '@dnd-kit/core';
import {findAllParentLayersRecursive, type ComponentLayer} from "./layer-utils.ts";
` +
		select(dnd, "UseDndEventHandlersProps") +
		`
interface Actions {
  pages: ComponentLayer[];
  moveLayer: (id: string, parent: string, position: number) => void;
  addComponentLayer: (component: string, parent: string, position: number) => void;
}
// 滚动生命周期由宿主 dnd-kit 管理。
const stopAutoScroll = () => {};
export const useDndEventHandlers = ({
  pages, moveLayer, addComponentLayer, setActiveLayerId, setNewComponentType, clearDragState, canDropOnLayer
}: Actions & Omit<UseDndEventHandlersProps, "stopAutoScroll">) => {
` +
		select(
			dnd,
			"isLayerDescendantOf",
			"handleDragStart",
			"handleDragEnd",
			"handleDragCancel",
		) +
		`
return {handleDragStart, handleDragEnd, handleDragCancel, isLayerDescendantOf};
};`,
);

write(
	"schema-utils.ts",
	`import {z} from "zod";\n` +
		select(
			lib + "store/schema-utils.ts",
			"getDefType",
			"getDef",
			"getDefaultProps",
			"getDefaultValue",
			"addDefaultValues",
		),
);
write(
	"editor-utils.ts",
	`import type { ComponentLayer, ComponentRegistry } from './layer-utils.ts'
type FieldConfigItem = string
` +
		select(
			lib + "store/editor-utils.ts",
			"fieldOverrideCache",
			"createCacheKey",
			"generateFieldOverrides",
		),
);
write(
	"auto-form.ts",
	`import type {z} from "zod";
` +
		select(
			"components/ui/auto-form/helpers.tsx",
			"getBaseSchema",
			"beautifyObjectName",
		) +
		`export const DEFAULT_ZOD_HANDLERS: Record<string,string> = ` +
		declaration(
			parse("components/ui/auto-form/config.ts"),
			"DEFAULT_ZOD_HANDLERS",
		).declarationList.declarations[0].initializer.getText() +
		";",
);
write(
	"layer-utils.ts",
	`import {getDefaultProps} from "./schema-utils.ts"
import type {ZodObject} from "zod"
export type ComponentLayer = {id:string,type:string,name?:string,props:Record<string,unknown>,children?:ComponentLayer[]}
export type ComponentRegistry = Record<string,{schema:ZodObject,defaultChildren?:ComponentLayer[],defaultVariableBindings?:Array<{variableId:string,propName:string}>,fieldOverrides?:Record<string,(layer:ComponentLayer)=>string>}>
` +
		select(
			lib + "store/layer-utils.ts",
			"visitLayer",
			"addLayer",
			"findAllParentLayersRecursive",
			"findLayerRecursive",
			"duplicateWithNewIdsAndName",
			"createId",
			"hasLayerChildren",
			"createComponentLayer",
			"moveLayer",
		) +
		`export function updateLayer(page:ComponentLayer,layerId:string,newProps:ComponentLayer['props'],layerRest?:Partial<Omit<ComponentLayer,'props'>>) {
` +
		select(lib + "store/layer-store.ts", "visitor") +
		`  return visitLayer(page,null,visitor)
}`,
);
const panel = parse(ui + "editor-panel.tsx");
const wrapper = find(
	panel,
	(n) =>
		ts.isJsxOpeningElement(n) && n.tagName.getText() === "TransformWrapper",
	"TransformWrapper",
);
const panelProps = wrapper.attributes.properties
	.filter(
		(p) =>
			!["initialScale", "initialPositionX", "initialPositionY"].includes(
				p.name.text,
			),
	)
	.map((p) => p.getText())
	.join(" ");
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
		`<TransformWrapper ref={transform} initialScale={scale} initialPositionX={x} initialPositionY={24} pinch={{disabled:true}} ${panelProps}>
<TransformComponent wrapperStyle={WRAPPER_STYLE} contentStyle={{width}}>
<div className="paper" style={{width}}>{renderer}</div>
</TransformComponent>
</TransformWrapper>)
}`,
);
const drop = declaration(parse(ui + "dnd/drop-zone.tsx"), "DropZone");
const options = declaration(drop, "isOver").declarationList.declarations[0]
	.initializer.arguments[0];
write(
	"drop-zone.jsx",
	`import {useDroppable} from "@dnd-kit/core"
export function DropZone({parentId,position,isDropValid,zone,children}){
const options=${options.getText()};
const {isOver,setNodeRef}=useDroppable({...options,id:zone+options.id});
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
		ts.transpile(
			select(
				row,
				"isRenaming",
				"handleOpen",
				"handleSelect",
				"handleRenameClick",
				"handleSaveRename",
				"handleCancelRename",
			),
			{
				target: ts.ScriptTarget.ESNext,
				alwaysStrict: false,
				module: ts.ModuleKind.ESNext,
			},
		) +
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
mkdirSync(target, {recursive: true});
for (const [file, text] of files) writeFileSync(join(target, file), text);
