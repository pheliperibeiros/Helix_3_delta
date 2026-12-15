import React, { useState, useRef } from 'react';
import {
  Trash2,
  Download,
  ZoomIn,
  ZoomOut,
  User,
  Building,
  MapPin,
  Calendar,
  Square,
  Image,
  StickyNote,
  FileCode,
  Camera,
  Save,
  FolderOpen,
  MousePointer2,
  Circle,
  Minus,
  LayoutGrid,
  CircleDot,
  Layers,
  GitFork,
  Share2,
  Shuffle,
  Sparkles,
  Lock,
  ChevronDown,
  ChevronUp,
  Waypoints,
  FileSpreadsheet,
  Search
} from 'lucide-react';
import { NodeType, ShapeType } from '../types';

export type RibbonTab = 'home' | 'insert' | 'layout' | 'file';

interface ToolbarProps {
  onAddNode: (type: NodeType) => void;
  onAddImageFiles: (files: FileList) => void;
  onOpenBatchImport: () => void;
  onClear: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom?: () => void;
  onDownload: (format: 'png' | 'jpeg' | 'svg') => void;
  onSaveProject: () => void;
  onSaveEncryptedProject?: () => void;
  onLoadProject: (file: File) => void;
  onRequestOpenProject?: () => Promise<boolean>;
  projectFileName?: string;
  isEncryptedProject?: boolean;
  scale: number;
  activeTool: 'CURSOR' | ShapeType;
  onSetTool: (tool: 'CURSOR' | ShapeType) => void;
  onAutoLayout: (layoutType: string) => void;
  onOptimizeConnections: () => void;
  isSearchOpen?: boolean;
  onToggleEntitySearch: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

interface RibbonGroupProps {
  label: string;
  isLast?: boolean;
  children: React.ReactNode;
}

const RibbonGroup: React.FC<RibbonGroupProps> = ({ label, isLast = false, children }) => (
  <div
    className={`flex flex-col justify-between shrink-0 ${
      isLast ? 'pr-1' : 'border-r border-slate-200 pr-3 mr-1'
    }`}
  >
    <div className="flex items-center gap-1 flex-1 min-h-0">{children}</div>
    <div className="text-[10px] font-medium text-slate-400 text-center leading-none pt-1 select-none whitespace-nowrap">
      {label}
    </div>
  </div>
);

interface RibbonLargeBtnProps {
  icon: React.ReactNode;
  label: string;
  sublabel?: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  accent?: 'blue' | 'emerald' | 'indigo' | 'amber' | 'default';
  title?: string;
  btnRef?: React.Ref<HTMLButtonElement>;
}

const RibbonLargeBtn: React.FC<RibbonLargeBtnProps> = ({
  icon,
  label,
  sublabel,
  onClick,
  active = false,
  danger = false,
  accent = 'default',
  title,
  btnRef,
}) => {
  const activeStyle =
    accent === 'indigo'
      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
      : 'bg-blue-50 text-blue-700 border-blue-200';

  const baseStyle = danger
    ? 'text-red-600 hover:bg-red-50 border-transparent hover:border-red-200'
    : active
      ? activeStyle
      : accent === 'emerald'
        ? 'text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 border-transparent hover:border-emerald-200'
        : accent === 'amber'
          ? 'text-slate-700 hover:bg-amber-50 hover:text-amber-800 border-transparent hover:border-amber-200'
          : 'text-slate-700 hover:bg-slate-100 border-transparent';

  return (
    <button
      ref={btnRef}
      type="button"
      onClick={onClick}
      title={title || label}
      className={`flex flex-col items-center justify-center gap-0.5 px-2.5 py-1 rounded-md border transition-colors min-w-[54px] h-[54px] whitespace-nowrap shrink-0 ${baseStyle}`}
    >
      <span className="flex items-center justify-center">{icon}</span>
      <span className="text-[11px] font-medium leading-tight">{label}</span>
      {sublabel && (
        <span className="text-[9px] text-slate-400 leading-none">{sublabel}</span>
      )}
    </button>
  );
};

interface RibbonCompactBtnProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  active?: boolean;
  title?: string;
}

const RibbonCompactBtn: React.FC<RibbonCompactBtnProps> = ({
  icon,
  label,
  onClick,
  active = false,
  title,
}) => (
  <button
    type="button"
    onClick={onClick}
    title={title || label}
    className={`flex items-center gap-1.5 px-2 py-[2px] rounded text-[11px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
      active
        ? 'bg-blue-50 text-blue-700 border-blue-200'
        : 'text-slate-700 hover:bg-slate-100 border-transparent'
    }`}
  >
    <span className="shrink-0 flex items-center">{icon}</span>
    <span>{label}</span>
  </button>
);

const Toolbar: React.FC<ToolbarProps> = ({
  onAddNode,
  onAddImageFiles,
  onOpenBatchImport,
  onClear,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onDownload,
  onSaveProject,
  onSaveEncryptedProject,
  onLoadProject,
  onRequestOpenProject,
  projectFileName,
  isEncryptedProject,
  scale,
  activeTool,
  onSetTool,
  onAutoLayout,
  onOptimizeConnections,
  isSearchOpen,
  onToggleEntitySearch,
  isCollapsed,
  onToggleCollapse,
}) => {
  const [activeTab, setActiveTab] = useState<RibbonTab>('home');
  const [layoutMenuPos, setLayoutMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [exportMenuPos, setExportMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [saveMenuPos, setSaveMenuPos] = useState<{ top: number; left: number } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const layoutBtnRef = useRef<HTMLButtonElement>(null);
  const exportBtnRef = useRef<HTMLButtonElement>(null);
  const saveMenuBtnRef = useRef<HTMLButtonElement>(null);

  const handleOpenClick = async () => {
    if (onRequestOpenProject) {
      const handledNatively = await onRequestOpenProject();
      if (handledNatively) return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onLoadProject(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      onAddImageFiles(files);
    }
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const selectTab = (tab: RibbonTab) => {
    setActiveTab(tab);
    if (isCollapsed) {
      onToggleCollapse();
    }
  };

  const toggleMenuAt = (
    ref: React.RefObject<HTMLButtonElement | null>,
    current: { top: number; left: number } | null,
    setter: React.Dispatch<React.SetStateAction<{ top: number; left: number } | null>>
  ) => {
    if (current) {
      setter(null);
      return;
    }
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setter({
      top: rect.bottom + 4,
      left: Math.min(rect.left, window.innerWidth - 270),
    });
  };

  const TABS: Array<{ id: RibbonTab; label: string }> = [
    { id: 'home', label: 'Início' },
    { id: 'insert', label: 'Inserir' },
    { id: 'layout', label: 'Layout e Conexões' },
    { id: 'file', label: 'Arquivo' },
  ];

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-white border-b border-slate-200 shadow-xs select-none export-exclude">
      {/* Hidden File Inputs */}
      <input
        type="file"
        ref={fileInputRef}
        className="hidden"
        accept=".hlx"
        onChange={handleFileChange}
      />
      <input
        type="file"
        ref={imageInputRef}
        className="hidden"
        accept="image/*"
        multiple
        onChange={handleImageFileChange}
      />

      {/* Row 1: Quick Access + Ribbon Tabs + Document Title + Collapse */}
      <div className="h-10 px-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {/* Quick Access Toolbar (Word QAT) */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handleOpenClick}
              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
              title="Abrir Projeto (.hlx) · Ctrl+O"
            >
              <FolderOpen size={15} />
            </button>

            <div className="flex items-center">
              <button
                type="button"
                onClick={onSaveProject}
                className={`p-1.5 rounded-l-md transition-colors ${
                  isEncryptedProject
                    ? 'text-amber-600 hover:bg-amber-100/70'
                    : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
                title={
                  isEncryptedProject
                    ? 'Salvar Documento (.hlx Encriptado) · Ctrl+S'
                    : 'Salvar Documento (.hlx) · Ctrl+S'
                }
              >
                {isEncryptedProject ? <Lock size={15} /> : <Save size={15} />}
              </button>
              <button
                ref={saveMenuBtnRef}
                type="button"
                onClick={() => {
                  setLayoutMenuPos(null);
                  setExportMenuPos(null);
                  toggleMenuAt(saveMenuBtnRef, saveMenuPos, setSaveMenuPos);
                }}
                className={`px-0.5 py-1.5 rounded-r-md transition-colors ${
                  isEncryptedProject
                    ? 'text-amber-600 hover:bg-amber-100/70'
                    : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
                title="Opções de Salvamento"
              >
                <ChevronDown size={13} />
              </button>
            </div>

            <button
              ref={exportBtnRef}
              type="button"
              onClick={() => {
                setLayoutMenuPos(null);
                setSaveMenuPos(null);
                toggleMenuAt(exportBtnRef, exportMenuPos, setExportMenuPos);
              }}
              className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 transition-colors"
              title="Exportar Imagem (PNG, JPEG, SVG)"
            >
              <Download size={15} />
            </button>
          </div>

          <div className="w-px h-4 bg-slate-300/80 shrink-0" />

          {/* Ribbon Tabs */}
          <nav className="flex items-end h-10 pt-1 gap-0.5 overflow-x-auto no-scrollbar" aria-label="Abas da Faixa de Opções">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id && !isCollapsed;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  className={`px-3.5 h-8 text-xs font-medium rounded-t-md border-t border-x transition-colors whitespace-nowrap shrink-0 flex items-center ${
                    isActive
                      ? 'bg-white text-blue-700 border-slate-200 font-semibold -mb-px pb-[1px]'
                      : 'bg-transparent text-slate-600 border-transparent hover:text-slate-900 hover:bg-slate-200/50'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Document Metadata + Quick Search + Collapse */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500 max-w-[260px] truncate">
            <span className="font-semibold text-slate-700">Hélix</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{projectFileName || 'Sem título'}</span>
            {isEncryptedProject && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-amber-700 font-medium whitespace-nowrap shrink-0">
                  <Lock size={11} />
                  <span>AES-256</span>
                </span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleEntitySearch}
            title="Pesquisar Entidade no Grafo (Ctrl+F)"
            className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
              isSearchOpen
                ? 'bg-blue-50 text-blue-700 border-blue-300'
                : 'bg-white text-slate-700 hover:bg-slate-100 border-slate-200'
            }`}
          >
            <Search size={13} className={isSearchOpen ? 'text-blue-600' : 'text-slate-500'} />
            <span className="hidden sm:inline">Buscar</span>
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors shrink-0"
            title={isCollapsed ? 'Expandir Faixa de Opções' : 'Recolher Faixa de Opções'}
          >
            {isCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
          </button>
        </div>
      </div>

      {/* Row 2: Ribbon Command Strip */}
      {!isCollapsed && (
        <div className="h-[78px] px-3 py-1.5 bg-white flex items-stretch gap-1 overflow-x-auto no-scrollbar">
          {activeTab === 'home' && (
            <>
              <RibbonGroup label="Ferramentas">
                <RibbonLargeBtn
                  icon={<MousePointer2 size={18} />}
                  label="Selecionar"
                  active={activeTool === 'CURSOR'}
                  onClick={() => onSetTool('CURSOR')}
                  title="Selecionar e Mover (Cursor)"
                />
                <div className="flex flex-col justify-center gap-0.5 pl-0.5">
                  <RibbonCompactBtn
                    icon={<Square size={12} />}
                    label="Retângulo"
                    active={activeTool === 'rectangle'}
                    onClick={() => onSetTool('rectangle')}
                    title="Desenhar Retângulo (Grupo)"
                  />
                  <RibbonCompactBtn
                    icon={<Circle size={12} />}
                    label="Círculo"
                    active={activeTool === 'circle'}
                    onClick={() => onSetTool('circle')}
                    title="Desenhar Círculo (Grupo)"
                  />
                  <RibbonCompactBtn
                    icon={<Minus size={12} className="-rotate-45" />}
                    label="Linha"
                    active={activeTool === 'line'}
                    onClick={() => onSetTool('line')}
                    title="Desenhar Linha Livre"
                  />
                </div>
              </RibbonGroup>

              <RibbonGroup label="Entidades">
                <RibbonLargeBtn
                  icon={<User size={18} className="text-blue-500" />}
                  label="Pessoa"
                  onClick={() => onAddNode(NodeType.PERSON)}
                  title="Adicionar Pessoa"
                />
                <RibbonLargeBtn
                  icon={<Building size={18} className="text-purple-500" />}
                  label="Organização"
                  onClick={() => onAddNode(NodeType.ORGANIZATION)}
                  title="Adicionar Organização / Empresa"
                />
                <RibbonLargeBtn
                  icon={<MapPin size={18} className="text-emerald-500" />}
                  label="Local"
                  onClick={() => onAddNode(NodeType.LOCATION)}
                  title="Adicionar Local / Endereço"
                />
                <RibbonLargeBtn
                  icon={<Calendar size={18} className="text-orange-500" />}
                  label="Evento"
                  onClick={() => onAddNode(NodeType.EVENT)}
                  title="Adicionar Evento"
                />
                <div className="flex flex-col justify-center gap-0.5 pl-0.5">
                  <RibbonCompactBtn
                    icon={<Square size={12} className="text-slate-500" />}
                    label="Genérico"
                    onClick={() => onAddNode(NodeType.GENERIC)}
                    title="Adicionar Nó Genérico"
                  />
                  <RibbonCompactBtn
                    icon={<StickyNote size={12} className="text-amber-500 fill-amber-100" />}
                    label="Post-it"
                    onClick={() => onAddNode(NodeType.POSTIT)}
                    title="Adicionar Post-it (Observação)"
                  />
                  <RibbonCompactBtn
                    icon={<Image size={12} className="text-pink-500" />}
                    label="Imagem"
                    onClick={() => imageInputRef.current?.click()}
                    title="Inserir Imagem como Entidade (ou Ctrl+V no Canvas)"
                  />
                </div>
              </RibbonGroup>

              <RibbonGroup label="Dados">
                <RibbonLargeBtn
                  icon={<FileSpreadsheet size={18} className="text-emerald-600" />}
                  label="Planilhas"
                  accent="emerald"
                  onClick={onOpenBatchImport}
                  title="Construir Grafo em Lote a partir de Planilhas (CSV, XLSX, XLS, ODS)"
                />
              </RibbonGroup>

              <RibbonGroup label="Grafo e Pesquisa">
                <RibbonLargeBtn
                  btnRef={layoutBtnRef}
                  icon={<LayoutGrid size={18} className="text-indigo-600" />}
                  label="Organizar ▾"
                  accent="indigo"
                  active={Boolean(layoutMenuPos)}
                  onClick={() => {
                    setExportMenuPos(null);
                    setSaveMenuPos(null);
                    toggleMenuAt(layoutBtnRef, layoutMenuPos, setLayoutMenuPos);
                  }}
                  title="Organização Automática do Grafo"
                />
                <RibbonLargeBtn
                  icon={<Waypoints size={18} className="text-indigo-600" />}
                  label="Otimizar"
                  accent="indigo"
                  onClick={onOptimizeConnections}
                  title="Otimizar trajetos das conexões livres"
                />
                <RibbonLargeBtn
                  icon={<Search size={18} className={isSearchOpen ? 'text-blue-600' : 'text-slate-600'} />}
                  label="Buscar"
                  active={Boolean(isSearchOpen)}
                  onClick={onToggleEntitySearch}
                  title="Pesquisar Entidade (Ctrl+F)"
                />
              </RibbonGroup>

              <RibbonGroup label="Zoom" isLast>
                <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-1.5 py-1">
                  <button
                    type="button"
                    onClick={onZoomOut}
                    className="p-1.5 hover:bg-white rounded text-slate-600 transition-colors"
                    title="Reduzir Zoom"
                  >
                    <ZoomOut size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={onResetZoom}
                    className="text-xs font-semibold w-12 text-center text-slate-700 tabular-nums hover:bg-white rounded py-1 transition-colors"
                    title="Restaurar zoom para 100%"
                  >
                    {Math.round(scale * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={onZoomIn}
                    className="p-1.5 hover:bg-white rounded text-slate-600 transition-colors"
                    title="Aumentar Zoom"
                  >
                    <ZoomIn size={15} />
                  </button>
                </div>
              </RibbonGroup>
            </>
          )}

          {activeTab === 'insert' && (
            <>
              <RibbonGroup label="Entidades">
                <RibbonLargeBtn
                  icon={<User size={18} className="text-blue-500" />}
                  label="Pessoa"
                  onClick={() => onAddNode(NodeType.PERSON)}
                />
                <RibbonLargeBtn
                  icon={<Building size={18} className="text-purple-500" />}
                  label="Organização"
                  onClick={() => onAddNode(NodeType.ORGANIZATION)}
                />
                <RibbonLargeBtn
                  icon={<MapPin size={18} className="text-emerald-500" />}
                  label="Local"
                  onClick={() => onAddNode(NodeType.LOCATION)}
                />
                <RibbonLargeBtn
                  icon={<Calendar size={18} className="text-orange-500" />}
                  label="Evento"
                  onClick={() => onAddNode(NodeType.EVENT)}
                />
                <RibbonLargeBtn
                  icon={<Square size={18} className="text-slate-500" />}
                  label="Genérico"
                  onClick={() => onAddNode(NodeType.GENERIC)}
                />
              </RibbonGroup>

              <RibbonGroup label="Mídia e Anotações">
                <RibbonLargeBtn
                  icon={<Image size={18} className="text-pink-500" />}
                  label="Imagem"
                  onClick={() => imageInputRef.current?.click()}
                  title="Inserir Imagem como Entidade (ou Ctrl+V no Canvas)"
                />
                <RibbonLargeBtn
                  icon={<StickyNote size={18} className="text-amber-500 fill-amber-100" />}
                  label="Post-it"
                  onClick={() => onAddNode(NodeType.POSTIT)}
                  title="Adicionar Post-it (Observação)"
                />
              </RibbonGroup>

              <RibbonGroup label="Formas e Grupos">
                <RibbonLargeBtn
                  icon={<Square size={18} className="text-slate-600" />}
                  label="Retângulo"
                  active={activeTool === 'rectangle'}
                  onClick={() => onSetTool('rectangle')}
                />
                <RibbonLargeBtn
                  icon={<Circle size={18} className="text-slate-600" />}
                  label="Círculo"
                  active={activeTool === 'circle'}
                  onClick={() => onSetTool('circle')}
                />
                <RibbonLargeBtn
                  icon={<Minus size={18} className="-rotate-45 text-slate-600" />}
                  label="Linha Livre"
                  active={activeTool === 'line'}
                  onClick={() => onSetTool('line')}
                />
              </RibbonGroup>

              <RibbonGroup label="Importação em Lote" isLast>
                <RibbonLargeBtn
                  icon={<FileSpreadsheet size={18} className="text-emerald-600" />}
                  label="Importar Planilhas"
                  accent="emerald"
                  onClick={onOpenBatchImport}
                  title="Importar planilhas CSV, XLSX, XLS ou ODS para construir o grafo em lote"
                />
              </RibbonGroup>
            </>
          )}

          {activeTab === 'layout' && (
            <>
              <RibbonGroup label="Disposição do Grafo">
                <RibbonLargeBtn
                  icon={<Sparkles size={18} className="text-indigo-600" />}
                  label="Sem Cruzamentos"
                  accent="indigo"
                  onClick={() => onAutoLayout('no-cross')}
                  title="Evita cruzamento de conexões e sobreposição"
                />
                <RibbonLargeBtn
                  icon={<LayoutGrid size={18} className="text-slate-600" />}
                  label="Grade"
                  onClick={() => onAutoLayout('grid')}
                  title="Distribui em linhas e colunas"
                />
                <RibbonLargeBtn
                  icon={<CircleDot size={18} className="text-slate-600" />}
                  label="Circular"
                  onClick={() => onAutoLayout('circle')}
                  title="Arranja os nós em círculo"
                />
                <RibbonLargeBtn
                  icon={<Layers size={18} className="text-slate-600" />}
                  label="Duplo Anel"
                  onClick={() => onAutoLayout('dual-ring')}
                  title="Nós centrais internos, demais externos"
                />
                <RibbonLargeBtn
                  icon={<GitFork size={18} className="text-slate-600 rotate-180" />}
                  label="Hierárquico"
                  onClick={() => onAutoLayout('hierarchical')}
                  title="Alinha por tipo de entidade"
                />
                <RibbonLargeBtn
                  icon={<Share2 size={18} className="text-slate-600" />}
                  label="Estrela"
                  onClick={() => onAutoLayout('star')}
                  title="Nó mais conectado no centro"
                />
                <RibbonLargeBtn
                  icon={<Shuffle size={18} className="text-slate-600" />}
                  label="Aleatório"
                  onClick={() => onAutoLayout('random')}
                  title="Espalha as entidades aleatoriamente"
                />
              </RibbonGroup>

              <RibbonGroup label="Conexões">
                <RibbonLargeBtn
                  icon={<Waypoints size={18} className="text-indigo-600" />}
                  label="Otimizar Trajetos"
                  accent="indigo"
                  onClick={onOptimizeConnections}
                  title="Escolhe os pontos de ancoragem mais próximos para arestas livres"
                />
              </RibbonGroup>

              <RibbonGroup label="Visualização" isLast>
                <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-md px-1.5 py-1">
                  <button
                    type="button"
                    onClick={onZoomOut}
                    className="p-1.5 hover:bg-white rounded text-slate-600 transition-colors"
                    title="Reduzir Zoom"
                  >
                    <ZoomOut size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={onResetZoom}
                    className="text-xs font-semibold w-12 text-center text-slate-700 tabular-nums hover:bg-white rounded py-1 transition-colors"
                    title="Restaurar zoom para 100%"
                  >
                    {Math.round(scale * 100)}%
                  </button>
                  <button
                    type="button"
                    onClick={onZoomIn}
                    className="p-1.5 hover:bg-white rounded text-slate-600 transition-colors"
                    title="Aumentar Zoom"
                  >
                    <ZoomIn size={15} />
                  </button>
                </div>
              </RibbonGroup>
            </>
          )}

          {activeTab === 'file' && (
            <>
              <RibbonGroup label="Projeto (.hlx)">
                <RibbonLargeBtn
                  icon={<FolderOpen size={18} className="text-slate-700" />}
                  label="Abrir (.hlx)"
                  onClick={handleOpenClick}
                  title="Abrir documento .hlx (Ctrl+O)"
                />
                <RibbonLargeBtn
                  icon={<Save size={18} className="text-slate-700" />}
                  label="Salvar Padrão"
                  onClick={onSaveProject}
                  title="Salva o projeto em formato .hlx legível (Ctrl+S)"
                />
                <RibbonLargeBtn
                  icon={<Lock size={18} className="text-amber-600" />}
                  label="Salvar Encriptado"
                  accent="amber"
                  onClick={() => {
                    if (onSaveEncryptedProject) onSaveEncryptedProject();
                    else onSaveProject();
                  }}
                  title="Salvar protegido por senha (AES-256-GCM + PBKDF2)"
                />
              </RibbonGroup>

              <RibbonGroup label="Exportar Imagem">
                <RibbonLargeBtn
                  icon={<Image size={18} className="text-slate-700" />}
                  label="Imagem PNG"
                  onClick={() => onDownload('png')}
                />
                <RibbonLargeBtn
                  icon={<Camera size={18} className="text-slate-700" />}
                  label="Imagem JPEG"
                  onClick={() => onDownload('jpeg')}
                />
                <RibbonLargeBtn
                  icon={<FileCode size={18} className="text-slate-700" />}
                  label="Vetor SVG"
                  onClick={() => onDownload('svg')}
                />
              </RibbonGroup>

              <RibbonGroup label="Área de Trabalho" isLast>
                <RibbonLargeBtn
                  icon={<Trash2 size={18} className="text-red-500" />}
                  label="Limpar Tudo"
                  danger
                  onClick={onClear}
                  title="Remover todas as entidades, conexões e formas do canvas"
                />
              </RibbonGroup>
            </>
          )}
        </div>
      )}

      {/* Fixed-positioned Dropdown Menus (never clipped by overflow-x-auto) */}
      {layoutMenuPos && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setLayoutMenuPos(null)} />
          <div
            style={{ top: layoutMenuPos.top, left: layoutMenuPos.left }}
            className="fixed w-64 bg-white rounded-lg shadow-xl border border-slate-200 z-50 flex flex-col py-1.5 overflow-hidden"
          >
            <div className="px-3 py-1 text-[11px] font-semibold text-slate-500 border-b border-slate-100 pb-1.5 mb-1">
              Layout Automático
            </div>
            <button
              type="button"
              onClick={() => {
                onAutoLayout('no-cross');
                setLayoutMenuPos(null);
              }}
              className="px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50/70 flex items-center gap-2.5 border-b border-slate-100 mb-1"
            >
              <Sparkles size={15} className="text-indigo-600 shrink-0" />
              <div>
                <div className="font-semibold text-indigo-700">Sem Cruzamentos</div>
                <div className="text-[10px] text-slate-500">Evita cruzamento de conexões e sobreposição</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                onAutoLayout('grid');
                setLayoutMenuPos(null);
              }}
              className="px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
            >
              <LayoutGrid size={14} className="text-slate-500" />
              <div>
                <div className="font-medium text-slate-800">Grade (Grid)</div>
                <div className="text-[10px] text-slate-400">Distribui em linhas e colunas</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                onAutoLayout('circle');
                setLayoutMenuPos(null);
              }}
              className="px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
            >
              <CircleDot size={14} className="text-slate-500" />
              <div>
                <div className="font-medium text-slate-800">Circular (Círculo)</div>
                <div className="text-[10px] text-slate-400">Arranja os nós em círculo</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                onAutoLayout('dual-ring');
                setLayoutMenuPos(null);
              }}
              className="px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
            >
              <Layers size={14} className="text-slate-500" />
              <div>
                <div className="font-medium text-slate-800">Duplo Anel</div>
                <div className="text-[10px] text-slate-400">Nós centrais internos, demais externos</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                onAutoLayout('hierarchical');
                setLayoutMenuPos(null);
              }}
              className="px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
            >
              <GitFork size={14} className="text-slate-500 rotate-180" />
              <div>
                <div className="font-medium text-slate-800">Hierárquico</div>
                <div className="text-[10px] text-slate-400">Alinha por tipo de entidade</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                onAutoLayout('star');
                setLayoutMenuPos(null);
              }}
              className="px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
            >
              <Share2 size={14} className="text-slate-500" />
              <div>
                <div className="font-medium text-slate-800">Estrela (Concentrado)</div>
                <div className="text-[10px] text-slate-400">Nó mais conectado no centro</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                onAutoLayout('random');
                setLayoutMenuPos(null);
              }}
              className="px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 border-t border-slate-100 mt-1 pt-1.5"
            >
              <Shuffle size={14} className="text-slate-500" />
              <div>
                <div className="font-medium text-slate-800">Aleatório</div>
                <div className="text-[10px] text-slate-400">Espalha as entidades aleatoriamente</div>
              </div>
            </button>
          </div>
        </>
      )}

      {saveMenuPos && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setSaveMenuPos(null)} />
          <div
            style={{ top: saveMenuPos.top, left: saveMenuPos.left }}
            className="fixed w-64 bg-white rounded-xl shadow-xl border border-slate-200 z-50 flex flex-col py-1.5 overflow-hidden"
          >
            <div className="px-3 py-1 text-[11px] font-semibold text-slate-500 border-b border-slate-100 pb-1.5 mb-1">
              Salvar Documento .hlx
            </div>
            <button
              type="button"
              onClick={() => {
                setSaveMenuPos(null);
                onSaveProject();
              }}
              className="px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 transition-colors"
            >
              <Save size={16} className="text-slate-500 shrink-0" />
              <div>
                <div className="font-semibold text-slate-800">Salvar Padrão</div>
                <div className="text-[10px] text-slate-400">Salva o projeto em formato .hlx legível</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveMenuPos(null);
                if (onSaveEncryptedProject) {
                  onSaveEncryptedProject();
                } else {
                  onSaveProject();
                }
              }}
              className="px-3 py-2 text-left text-xs text-slate-700 hover:bg-amber-50/70 flex items-center gap-2.5 transition-colors border-t border-slate-100"
            >
              <Lock size={16} className="text-amber-600 shrink-0" />
              <div>
                <div className="font-semibold text-amber-700 flex items-center gap-1.5">
                  <span>Salvar Encriptado</span>
                  <span className="text-[10px] text-amber-700 font-mono">· AES-256</span>
                </div>
                <div className="text-[10px] text-slate-500">Protegido por senha (AES-256-GCM + PBKDF2)</div>
              </div>
            </button>
          </div>
        </>
      )}

      {exportMenuPos && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setExportMenuPos(null)} />
          <div
            style={{ top: exportMenuPos.top, left: exportMenuPos.left }}
            className="fixed w-44 bg-white rounded-lg shadow-xl border border-slate-200 z-50 flex flex-col py-1 overflow-hidden"
          >
            <button
              type="button"
              onClick={() => {
                onDownload('png');
                setExportMenuPos(null);
              }}
              className="px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
            >
              <Image size={14} /> Imagem PNG
            </button>
            <button
              type="button"
              onClick={() => {
                onDownload('jpeg');
                setExportMenuPos(null);
              }}
              className="px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
            >
              <Camera size={14} /> Imagem JPEG
            </button>
            <button
              type="button"
              onClick={() => {
                onDownload('svg');
                setExportMenuPos(null);
              }}
              className="px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
            >
              <FileCode size={14} /> Vetor SVG
            </button>
          </div>
        </>
      )}
    </header>
  );
};

export default Toolbar;
