# AGENTS.md

Agent-focused instructions for working on the UI Builder project.

## Project Overview

UI Builder is a shadcn/ui component that provides a Figma-style visual editor for React applications. It allows non-developers to compose pages using existing React components, with layouts saved as JSON.

**Core folders** (the UI Builder package):
- `components/ui/ui-builder/` - UI components for the editor
- `lib/ui-builder/` - Store, utilities, and registry definitions
- `__tests__/` - Test files
- `app/docs/` - Documentation site (must be updated if component APIs change)

**Do not modify** other `components/ui/` files — they are standard shadcn components. If you need to add a new component or update existing run `npx shadcn@latest add ...` to add the component to the shadcn registry.

## Setup Commands

```bash
# Install dependencies
npm install

# Start dev server (usually already running on port 3000)
npm run dev

# Run tests with coverage
npm run test -- --coverage

# Lint check
npx eslint components/ui/ui-builder/ lib/ --max-warnings 0

# Type check
npx tsc --noEmit

# Build the shadcn registry
npm run build-registry
```

## Validation Workflow

After making changes, always run these checks in order:

1. `npx eslint components/ui/ui-builder/ lib/ --max-warnings 0`
2. `npx tsc --noEmit`
3. `npm run test`
4. `npm run build-registry`

**Important**: If you've changed component APIs (props, types, or public interfaces), update the documentation in `app/docs/docs-data/docs-page-layers/` to reflect the changes.

The CI pipeline (`.github/workflows/pull-request-tests.yml`) enforces 90% test coverage.

## Key Architecture

### Component Registry System

Components are defined in `ComponentRegistry` objects with:
- `component` - The React component
- `schema` - Zod schema for props (enables auto-form generation)
- `from` - Import path for code generation
- `fieldOverrides` - Custom form field behavior

```typescript
const myRegistry: ComponentRegistry = {
  Button: {
    component: Button,
    schema: z.object({
      className: z.string().optional(),
      variant: z.enum(["default", "destructive"]).default("default"),
    }),
    from: "@/components/ui/button",
    fieldOverrides: commonFieldOverrides()
  }
};
```

### Layer-Based Architecture

UI is a tree of `ComponentLayer` objects:
```typescript
interface ComponentLayer {
  id: string;
  type: string;      // Registry key
  name: string;      // Display name
  props: Record<string, any>;
  children?: ComponentLayer[] | string;
}
```

### State Management

- **Zustand** for global state (`layer-store.ts`, `editor-store.ts`)
- **Zod** for schema validation (v4 - see below)
- **react-hook-form** with `@hookform/resolvers` for forms

## Zod v4 Usage (CRITICAL)

This project uses **Zod v4**. Key differences from v3:

### Internal API Access
```typescript
// ❌ Zod v3 (old)
schema._def.typeName
schema._def.defaultValue()

// ✅ Zod v4 (current)
schema._zod.def.type        // e.g., "string", "object", "default"
schema._zod.def.defaultValue // Value directly, not a function
```

### Type Checking
```typescript
// ❌ Zod v3 - instanceof checks
if (schema instanceof ZodOptional) { ... }

// ✅ Zod v4 - use def.type
const defType = (schema as any)._zod?.def?.type;
if (defType === "optional") { ... }
```

### Type Names
Zod v4 uses lowercase type names: `"string"`, `"number"`, `"object"`, `"enum"`, `"optional"`, `"default"`, `"nullable"`.

See `lib/ui-builder/store/schema-utils.ts` for helper functions.

## Auto-Form Component

Located at `components/ui/auto-form/`. Key files:
- `index.tsx` - Main AutoForm component
- `helpers.tsx` - Zod schema utilities (formerly `utils.tsx`)
- `types.ts` - TypeScript types
- `fields/` - Field components (input, checkbox, date, enum, etc.)
- `shared-form-types.ts` - Shared type definitions

### Auto-Form API
```typescript
<AutoForm
  formSchema={zodSchema}
  values={currentValues}
  onValuesChange={(values) => handleChange(values)}
  onParsedValuesChange={(validValues) => handleValidChange(validValues)}
  fieldConfig={customFieldConfig}
/>
```

## File Structure Conventions

- Test files: `__tests__/{componentName}.test.tsx`
- Lowercase with dashes for directories: `components/ui-builder`
- Structure: static content → types → exported components → subcomponents → helpers

## Testing Guidelines

- Use Jest + `@testing-library/react`
- Mock complex UI components (dropdown-menu, react-markdown)
- Test component registry definitions, layer manipulation, variable binding
- Aim for 90% coverage

```typescript
// Mock example
jest.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }) => <div>{children}</div>,
  // ...
}));
```

## Common Patterns

### Field Overrides
```typescript
import { 
  commonFieldOverrides, 
  classNameFieldOverrides, 
  childrenFieldOverrides 
} from "@/lib/ui-builder/registry/form-field-overrides";
```

### Variable Resolution
```typescript
import { resolveVariableReferences } from "@/lib/ui-builder/utils/variable-resolver";
const resolvedProps = resolveVariableReferences(layer.props, variables);
```

### Schema Patching
```typescript
import { patchSchema, addDefaultValues } from "@/lib/ui-builder/store/schema-utils";
const formSchema = addDefaultValues(patchSchema(schema), currentValues);
```

## Registry Build

The project is distributed as a shadcn registry. The build script at `scripts/build.ts`:
- Collects files from `components/ui/ui-builder/`, `lib/ui-builder/`, `hooks/`
- Outputs to `registry/block-registry.json`
- References external dependencies like auto-form from: `https://raw.githubusercontent.com/better-stack-ai/form-builder/refs/heads/main/registry/auto-form.json`

## Gotchas

1. **Don't run `npm run dev`** - The dev server is typically already running on port 3000

2. **Zod v4 breaking changes** - Always use `._zod.def` not `._def`

3. **Auto-form imports** - Use `@/components/ui/auto-form/helpers` (not `utils`)

4. **Registry dependencies** - Handled by shadcn CLI, avoid manual npm installs for registry components

5. **Type comparisons** - Use string literals like `"ZodDate"`, `"ZodEnum"` instead of `z.ZodFirstPartyTypeKind.*`

6. **Nullable vs Optional** - In Zod v4, nullable means "can be null" not "is optional with default"

## Documentation

The documentation site is located at `app/docs/`. Documentation content is stored in `app/docs/docs-data/docs-page-layers/` as TypeScript files.

**When to update docs:**
- Component API changes (props, types, interfaces)
- New features or capabilities
- Breaking changes or deprecations
- Updated examples or usage patterns

The docs are rendered at https://uibuilder.app/ and should stay in sync with the codebase.

## External Documentation

- For outdated library knowledge, use Context7 tool or search the web.
- Zod v4 migration guide: https://zod.dev/v4/changelog
- Shadcn UI: https://ui.shadcn.com/
- Project docs: https://uibuilder.app/

## 工程化要求

从需求确定可观察的结果，按变更影响选择适用条款和验证深度。沿用项目已有的工具与发布流程，简单改动无需另建文档、框架或审批环节。

1. **架构与树状模块化**　从完整用例自上而下拆分职责，每条业务规则、每份可变状态和每项副作用有唯一负责的模块。父模块通过稳定的公开入口组合能力。子模块不反向依赖父级聚合入口，兄弟模块不互改私有状态。合同不变时，替换实现应无需修改消费者。
2. **接口合同**　实现前从调用方明确输入域、前置条件、输出、后置条件、不变量、错误与副作用。说明重复调用、并发语义以及资源由谁创建、使用和释放。变更合同要同步核对真实调用方、默认装配和测试替身。
3. **正确性与形式化验证**　从函数、子模块、父流程到真实应用自下而上验证。父层单独验证权限、参数映射、事务、时序和失败组合。对授权、计费、额度、删除和恢复等关键规则，明确不变量。按风险选用 L1 类型与静态约束、L2 合同示例与边界测试、L3 属性测试与组合枚举、L4 有限状态模型检查、L5 数学或定理证明。严格的形式化验证需要数学规格和模型检查或证明。说明假设、边界、模型与实现的对应关系及未覆盖范围，保留反例作为回归。不得将抽样或有限用例通过称为系统已获证明。
4. **代码可维护性**　统一命名、目录、格式、封装、异步和错误处理。主流程按业务顺序可读，等待与失败路径清晰。按职责和生命周期拆分，移除重复规则、无策略转发和已退役入口，避免按行数或层数机械拆分。
5. **数据与一致性**　为每项事实指定权威来源。持久化约束、事务和并发写入规则应维护业务不变量。明确缓存的更新与失效时机，验证历史数据兼容、迁移、删除和恢复结果。
6. **状态与生命周期**　明确初态、合法迁移、非法操作的结果、终态与恢复条件。按合同覆盖重复、并发、乱序、取消、超时、中断和重放。区分明确失败、部分成功、回执未知与提交后的清理失败，结果未知时先核对原操作。
7. **测试与回归**　依据需求独立推导预期，函数断言返回值或错误，模块通过公开操作观察持久事实和用户结果。避免复制生产算法或断言私有细节。隔离测试资源，确保可重复执行、失败可定位。缺陷先复现再修复，保留回归用例，按调用链选择相邻验证。
8. **依赖与复用**　优先复用现有能力和成熟库，核对版本与正式 API，统一管理依赖。产品层依赖业务能力，业务能力依赖基础设施。共享能力允许多方复用，依赖保持有向无环，禁止深导入。可选功能按需装配。
9. **配置与环境**　记录从干净环境初始化、运行、测试和构建的命令，锁定工具与依赖版本。隔离开发、测试、预览与生产资源，校验所需配置，缺失时明确报错。密钥与源码、构建产物分离。
10. **安全与审计**　校验外部输入，在可信边界认证身份、检查操作权限、租户隔离和资源归属。限制外部访问，删除前核对目标与授权。敏感操作保留可追溯的脱敏记录，日志、测试数据和公开错误不得泄露凭据、个人信息或原始错误。
11. **交付与运行**　把版本、影响范围、自动化检查、产物与迁移对应起来。发布前核对同一版本的证据，部署后验证关键流程。按风险明确监控信号、故障定位与恢复办法，结合实际负载评估性能和成本。
12. **文档与 AI 协作**　从仓库规则能找到模块归属、公开合同、真实消费者、验证命令、发布流程和关键决策。变更时同步维护，稳定且可自动检查的约束优先交给工具。新人和新的 Codex 会话应能仅凭仓库资料接手。

**交付自检**　新增功能能找到归属，修改规则只需改权威实现，替换模块不影响合同，删除功能能清理依赖，规模扩大时改动仍可局部完成。交付说明写清改了什么、影响谁、验证了什么、尚有哪些风险，以及发生故障如何恢复。

修改编辑器时，从图层操作验证对外文档、撤销和重做结果。涉及注册表时，核对生成物和实际消费入口。

## 新项目默认继承

创建独立项目时，把上述 12 项工程化要求写入仓库内的 `AGENTS.md` 和 `docs/context/development-guide.md` 或等效规范，链接项目自己的开发与验证说明。已有规范就地补充，保留项目专属约束。工作区内新建应用时，使用模板或随应用创建本地规则入口，通过相对链接继承共享规范。覆盖每条创建路径，检查实际生成目录中的链接能打开完整规范。独立迁出时带上规范，不依赖原仓库、个人机器或历史对话。
