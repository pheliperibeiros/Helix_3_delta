import React, { useState, useMemo, useRef, useEffect, useDeferredValue } from 'react';
import {
  X, Upload, FileSpreadsheet, Plus, Trash2, ArrowRight, ArrowLeft, ArrowLeftRight,
  Minus, User, Building, MapPin, Calendar, Square, Check, AlertTriangle,
  Search, AlignJustify, MoreHorizontal, Loader2
} from 'lucide-react';
import {
  AttributeMapping,
  BatchImportMode,
  BatchMappingConfig,
  ConflictStrategy,
  DuplicateEdgeStrategy,
  EdgeData,
  EdgeDirectionCondition,
  EdgeDirectionConditionMode,
  EntityMappingConfig,
  EntityTypeRule,
  NodeData,
  NodeType,
  ParsedSpreadsheetSource,
} from '../types';
import {
  buildBatchGraph,
  buildBatchGraphAsync,
  parseSpreadsheetFiles,
  suggestInitialBatchConfig,
} from '../services/spreadsheetService';
import { DETAIL_ICONS_LIST, DetailIcon } from './DetailIcon';

interface SpreadsheetBatchModalProps {
  isOpen: boolean;
  initialFiles?: File[];
  existingNodes: NodeData[];
  existingEdges: EdgeData[];
  onClose: () => void;
  onConfirmImport: (
    nodes: NodeData[],
    edges: EdgeData[],
    postLayout: BatchMappingConfig['postLayout'],
    clearShapes: boolean,
    summaryText: string
  ) => void;
}

const EDGE_COLORS = ['#64748b', '#2563eb', '#dc2626', '#d97706', '#16a34a', '#9333ea', '#0f172a'];

const NODE_TYPE_RULE_OPTIONS: Array<{ value: EntityTypeRule; label: string }> = [
  { value: 'auto-pf-pj', label: 'Auto-detectar PF (CPF) / PJ (CNPJ)' },
  { value: 'person', label: 'Sempre Pessoa (PF)' },
  { value: 'organization', label: 'Sempre Organização (PJ)' },
  { value: 'location', label: 'Sempre Local' },
  { value: 'event', label: 'Sempre Evento' },
  { value: 'generic', label: 'Sempre Genérico' },
  { value: 'from-column', label: 'Ler de coluna da planilha' },
];

const getNodeTypeBadge = (type: NodeType, kind?: 'PF' | 'PJ' | 'OTHER') => {
  if (kind === 'PF' || type === NodeType.PERSON) {
    return {
      label: kind === 'PF' ? 'PF · Pessoa' : 'Pessoa',
      icon: <User size={13} className="text-blue-600 shrink-0" />,
      textClass: 'text-blue-700',
    };
  }
  if (kind === 'PJ' || type === NodeType.ORGANIZATION) {
    return {
      label: kind === 'PJ' ? 'PJ · Empresa' : 'Organização',
      icon: <Building size={13} className="text-purple-600 shrink-0" />,
      textClass: 'text-purple-700',
    };
  }
  if (type === NodeType.LOCATION) {
    return {
      label: 'Local',
      icon: <MapPin size={13} className="text-emerald-600 shrink-0" />,
      textClass: 'text-emerald-700',
    };
  }
  if (type === NodeType.EVENT) {
    return {
      label: 'Evento',
      icon: <Calendar size={13} className="text-amber-600 shrink-0" />,
      textClass: 'text-amber-700',
    };
  }
  return {
    label: 'Genérico',
    icon: <Square size={13} className="text-slate-500 shrink-0" />,
    textClass: 'text-slate-600',
  };
};

interface AttributeEditorProps {
  title: string;
  headers: string[];
  attributes: AttributeMapping[];
  excludedColumns: string[];
  onChange: (next: AttributeMapping[]) => void;
}

const AttributeListEditor: React.FC<AttributeEditorProps> = ({
  title,
  headers,
  attributes,
  excludedColumns,
  onChange,
}) => {
  const [openIconPickerId, setOpenIconPickerId] = useState<string | null>(null);

  const handleAdd = () => {
    const used = new Set([...excludedColumns, ...attributes.map(a => a.column)]);
    const nextCol = headers.find(h => !used.has(h)) || headers[0] || '';
    if (!nextCol) return;
    onChange([
      ...attributes,
      {
        id: `attr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        column: nextCol,
        icon: 'hash',
        prefix: `${nextCol}: `,
      },
    ]);
  };

  const handleAddRemaining = () => {
    const used = new Set([...excludedColumns, ...attributes.map(a => a.column)]);
    const remaining = headers.filter(h => !used.has(h));
    if (remaining.length === 0) return;
    const added: AttributeMapping[] = remaining.map((col, idx) => ({
      id: `attr-${Date.now()}-${idx}`,
      column: col,
      icon: 'hash',
      prefix: `${col}: `,
    }));
    onChange([...attributes, ...added]);
  };

  const updateRow = (id: string, patch: Partial<AttributeMapping>) => {
    onChange(attributes.map(a => (a.id === id ? { ...a, ...patch } : a)));
  };

  const removeRow = (id: string) => {
    onChange(attributes.filter(a => a.id !== id));
  };

  return (
    <div className="space-y-2 pt-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600">{title}</span>
        <div className="flex items-center gap-2 shrink-0">
          {headers.length > attributes.length + excludedColumns.length && (
            <button
              type="button"
              onClick={handleAddRemaining}
              className="text-xs text-slate-500 hover:text-slate-800 whitespace-nowrap"
            >
              Adicionar todas
            </button>
          )}
          <button
            type="button"
            onClick={handleAdd}
            disabled={headers.length === 0}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 flex items-center gap-1 whitespace-nowrap disabled:opacity-40"
          >
            <Plus size={13} /> Adicionar atributo
          </button>
        </div>
      </div>

      {attributes.length === 0 ? (
        <p className="text-xs text-slate-400 py-1.5">Nenhum atributo extra mapeado.</p>
      ) : (
        <div className="space-y-1.5">
          {attributes.map(attr => (
            <div
              key={attr.id}
              className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-1.5 relative"
            >
              {/* Icon Picker Button */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setOpenIconPickerId(openIconPickerId === attr.id ? null : attr.id)}
                  className="w-8 h-8 flex items-center justify-center bg-white border border-slate-300 rounded-md hover:bg-slate-100 text-slate-700"
                  title="Escolher ícone deste atributo"
                >
                  <DetailIcon iconName={attr.icon} size={14} />
                </button>

                {openIconPickerId === attr.id && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setOpenIconPickerId(null)}
                    />
                    <div className="absolute bottom-full left-0 mb-1.5 w-64 p-2 bg-white border border-slate-200 shadow-xl rounded-lg z-50 grid grid-cols-6 gap-1">
                      {DETAIL_ICONS_LIST.map(ic => (
                        <button
                          key={ic.id}
                          type="button"
                          onClick={() => {
                            updateRow(attr.id, { icon: ic.id });
                            setOpenIconPickerId(null);
                          }}
                          className={`p-1.5 rounded hover:bg-blue-50 flex items-center justify-center ${
                            attr.icon === ic.id ? 'bg-blue-100 text-blue-700' : 'text-slate-600'
                          }`}
                          title={ic.label}
                        >
                          <DetailIcon iconName={ic.id} size={15} />
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Column Select */}
              <select
                value={attr.column}
                onChange={e => updateRow(attr.id, { column: e.target.value })}
                className="flex-1 min-w-0 bg-white border border-slate-200 rounded-md px-2 py-1.5 text-xs text-slate-800 outline-none focus:border-blue-500"
              >
                {headers.map(h => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>

              {/* Optional Prefix */}
              <input
                type="text"
                value={attr.prefix || ''}
                onChange={e => updateRow(attr.id, { prefix: e.target.value })}
                placeholder="Prefixo (ex: Cargo: )"
                className="w-28 bg-white border border-slate-200 rounded-md px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
              />

              <button
                type="button"
                onClick={() => removeRow(attr.id)}
                className="p-1.5 text-slate-400 hover:text-red-600 rounded shrink-0"
                title="Remover atributo"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const SpreadsheetBatchModal: React.FC<SpreadsheetBatchModalProps> = ({
  isOpen,
  initialFiles,
  existingNodes,
  existingEdges,
  onClose,
  onConfirmImport,
}) => {
  const [sources, setSources] = useState<ParsedSpreadsheetSource[]>([]);
  const [config, setConfig] = useState<BatchMappingConfig>(() =>
    suggestInitialBatchConfig([], existingNodes.length > 0)
  );
  const [usePerSourceMapping, setUsePerSourceMapping] = useState(false);
  const [activeEditSourceId, setActiveEditSourceId] = useState<string | null>(null);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [previewTab, setPreviewTab] = useState<'rows' | 'entities'>('rows');
  const [previewSearch, setPreviewSearch] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateProgress, setGenerateProgress] = useState<{ processed: number; total: number } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load initial files passed from canvas drop
  useEffect(() => {
    if (!isOpen) return;
    if (initialFiles && initialFiles.length > 0) {
      handleAddFiles(initialFiles);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialFiles]);

  const handleAddFiles = async (files: FileList | File[]) => {
    setIsLoadingFiles(true);
    setParseError(null);
    try {
      const parsed = await parseSpreadsheetFiles(files);
      if (parsed.length === 0) {
        setParseError('Nenhuma planilha válida com cabeçalho e linhas preenchidas foi encontrada nos arquivos selecionados.');
        return;
      }

      setSources(prev => {
        const merged = [...prev, ...parsed];
        if (prev.length === 0) {
          const suggested = suggestInitialBatchConfig(merged, existingNodes.length > 0);
          setConfig(suggested);
          setActiveEditSourceId(merged[0]?.id || null);
        }
        return merged;
      });
    } catch (err: any) {
      console.error('Erro ao ler planilhas:', err);
      setParseError(err?.message || 'Não foi possível ler um ou mais arquivos de planilha.');
    } finally {
      setIsLoadingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleToggleSource = (id: string) => {
    setSources(prev => prev.map(s => (s.id === id ? { ...s, enabled: !s.enabled } : s)));
  };

  const handleRemoveSource = (id: string) => {
    setSources(prev => {
      const next = prev.filter(s => s.id !== id);
      if (activeEditSourceId === id) {
        setActiveEditSourceId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleClearAllSources = () => {
    setSources([]);
    setActiveEditSourceId(null);
    setParseError(null);
  };

  // Active source being edited (for per-source mapping or union of headers)
  const enabledSources = useMemo(() => sources.filter(s => s.enabled), [sources]);

  const activeSource = useMemo(() => {
    if (usePerSourceMapping && activeEditSourceId) {
      return sources.find(s => s.id === activeEditSourceId) || enabledSources[0] || sources[0];
    }
    return enabledSources[0] || sources[0];
  }, [sources, enabledSources, usePerSourceMapping, activeEditSourceId]);

  const availableHeaders = useMemo(() => {
    if (usePerSourceMapping && activeSource) {
      return activeSource.headers;
    }
    const union = new Set<string>();
    enabledSources.forEach(s => s.headers.forEach(h => union.add(h)));
    if (union.size === 0 && sources[0]) {
      sources[0].headers.forEach(h => union.add(h));
    }
    return Array.from(union);
  }, [enabledSources, sources, usePerSourceMapping, activeSource]);

  const currentEditingConfig: BatchMappingConfig = useMemo(() => {
    if (usePerSourceMapping && activeSource) {
      return activeSource.customMapping || suggestInitialBatchConfig([activeSource], existingNodes.length > 0);
    }
    return config;
  }, [usePerSourceMapping, activeSource, config, existingNodes.length]);

  const updateEditingConfig = (updater: (prev: BatchMappingConfig) => BatchMappingConfig) => {
    if (usePerSourceMapping && activeSource) {
      setSources(prev =>
        prev.map(s => {
          if (s.id !== activeSource.id) return s;
          const base = s.customMapping || suggestInitialBatchConfig([s], existingNodes.length > 0);
          return { ...s, customMapping: updater(base) };
        })
      );
    } else {
      setConfig(prev => updater(prev));
    }
  };

  const updateEntityCfg = (which: 'source' | 'target', patch: Partial<EntityMappingConfig>) => {
    updateEditingConfig(prev => ({
      ...prev,
      [which]: { ...prev[which], ...patch },
    }));
  };

  const defaultDirectionCondition: EdgeDirectionCondition = {
    mode: 'fixed',
    column: '',
    forwardValues: 'C, Crédito, Entrada',
    reverseValues: 'D, Débito, Saída',
    positiveDirection: 'forward',
    fallbackDirection: 'forward',
  };

  const activeDirectionCondition: EdgeDirectionCondition =
    currentEditingConfig.edge.directionCondition || defaultDirectionCondition;

  const updateDirectionCondition = (patch: Partial<EdgeDirectionCondition>) => {
    updateEditingConfig(prev => ({
      ...prev,
      edge: {
        ...prev.edge,
        directionCondition: {
          ...(prev.edge.directionCondition || defaultDirectionCondition),
          ...patch,
        },
      },
    }));
  };

  // Defer preview inputs so typing in prefix/label fields never stalls UI
  const deferredConfig = useDeferredValue(config);
  const deferredEnabledSources = useDeferredValue(enabledSources);
  const deferredSearch = useDeferredValue(previewSearch);

  // Instant sampled live preview (capped at 600 rows so 50k+ row sheets stay <5ms while configuring)
  const previewResult = useMemo(() => {
    if (deferredEnabledSources.length === 0) return null;
    return buildBatchGraph(deferredEnabledSources, deferredConfig, existingNodes, existingEdges, {
      usePerSourceMapping,
      maxTotalRows: 600,
      previewRowLimit: 120,
      entityTrackingLimit: 400,
    });
  }, [deferredEnabledSources, deferredConfig, existingNodes, existingEdges, usePerSourceMapping]);

  const filteredPreviewRows = useMemo(() => {
    if (!previewResult) return [];
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return previewResult.previewRows;
    return previewResult.previewRows.filter(
      r =>
        r.sourceLabel.toLowerCase().includes(q) ||
        r.sourceIdRaw.toLowerCase().includes(q) ||
        (r.targetLabel || '').toLowerCase().includes(q) ||
        (r.targetIdRaw || '').toLowerCase().includes(q) ||
        (r.edgeLabel || '').toLowerCase().includes(q)
    );
  }, [previewResult, deferredSearch]);

  const filteredEntities = useMemo(() => {
    if (!previewResult) return [];
    const q = deferredSearch.trim().toLowerCase();
    if (!q) return previewResult.consolidatedEntities;
    return previewResult.consolidatedEntities.filter(
      e =>
        e.label.toLowerCase().includes(q) ||
        e.canonicalId.toLowerCase().includes(q)
    );
  }, [previewResult, deferredSearch]);

  const visibleEntities = useMemo(() => filteredEntities.slice(0, 120), [filteredEntities]);

  const canSubmit = useMemo(() => {
    if (isGenerating || enabledSources.length === 0 || !previewResult) return false;
    if (!currentEditingConfig.source.idColumn && !currentEditingConfig.source.labelColumn) return false;
    return true;
  }, [isGenerating, enabledSources.length, previewResult, currentEditingConfig]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (enabledSources.length === 0 || isGenerating) return;
    setIsGenerating(true);
    setParseError(null);
    const totalRows = enabledSources.reduce((acc, s) => acc + s.rows.length, 0);
    setGenerateProgress({ processed: 0, total: totalRows });

    try {
      const fullResult = await buildBatchGraphAsync(
        enabledSources,
        config,
        existingNodes,
        existingEdges,
        {
          usePerSourceMapping,
          previewRowLimit: 0,
          entityTrackingLimit: 0,
          onProgress: (processed, total) => setGenerateProgress({ processed, total }),
        }
      );

      const { stats } = fullResult;
      const parts: string[] = [];
      if (stats.createdNodes > 0) parts.push(`${stats.createdNodes} entidade(s) criada(s)`);
      if (stats.mergedNodes > 0) parts.push(`${stats.mergedNodes} mesclada(s)`);
      if (stats.replacedNodes > 0) parts.push(`${stats.replacedNodes} substituída(s)`);
      if (stats.createdEdges > 0) parts.push(`${stats.createdEdges} conexão(ões) gerada(s)`);
      const summaryText = parts.length > 0 ? parts.join(' · ') : 'Importação concluída.';

      onConfirmImport(
        fullResult.nodes,
        fullResult.edges,
        config.postLayout,
        config.conflictStrategy === 'clear-all',
        summaryText
      );
    } catch (err: any) {
      console.error('Erro ao gerar grafo em lote:', err);
      setParseError(err?.message || 'Falha ao processar os dados da planilha.');
    } finally {
      setIsGenerating(false);
      setGenerateProgress(null);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center z-[130] export-exclude p-4"
      onPointerDown={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden"
        onPointerDown={e => e.stopPropagation()}
        onDragOver={e => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={e => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files?.length) {
            handleAddFiles(e.dataTransfer.files);
          }
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".csv,.xlsx,.xls,.ods"
          className="hidden"
          onChange={e => {
            if (e.target.files?.length) handleAddFiles(e.target.files);
          }}
        />

        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0 bg-white">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 leading-tight">
              Construção em Lote por Planilhas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Importe CSV, XLSX, XLS ou ODS · Configure ID único, ícones de atributos e identificação automática de PF (CPF) e PJ (CNPJ)
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus size={14} /> Adicionar Planilha(s)
            </button>
            {sources.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllSources}
                className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg whitespace-nowrap shrink-0"
              >
                Limpar lista
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              title="Fechar"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Error banner */}
        {parseError && (
          <div className="px-6 py-2.5 bg-red-50 border-b border-red-200 text-red-700 text-xs flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{parseError}</span>
            </div>
            <button onClick={() => setParseError(null)} className="text-red-500 hover:text-red-700">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Body: Empty Dropzone OR 2-Column Split Workspace */}
        {sources.length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-8 bg-slate-50/60">
            <div
              onClick={() => fileInputRef.current?.click()}
              className={`w-full max-w-xl border-2 border-dashed rounded-xl p-10 flex flex-col items-center text-center cursor-pointer transition-colors ${
                isDragOver
                  ? 'border-blue-500 bg-blue-50/70'
                  : 'border-slate-300 bg-white hover:border-blue-400 hover:bg-slate-50/50'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 mb-4">
                <FileSpreadsheet size={24} />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">
                {isLoadingFiles ? 'Lendo planilhas...' : 'Selecione ou arraste uma ou mais planilhas'}
              </h3>
              <p className="text-xs text-slate-500 mt-1.5 max-w-md leading-relaxed">
                Suporta arquivos <strong>.csv</strong>, <strong>.xlsx</strong>, <strong>.xls</strong> e <strong>.ods</strong> (inclusive múltiplas abas e múltiplos documentos simultaneamente).
              </p>
              <button
                type="button"
                className="mt-5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium rounded-lg flex items-center gap-2 whitespace-nowrap"
              >
                <Upload size={14} /> Escolher Arquivos
              </button>
            </div>
          </div>
        ) : (
          <div className={`flex-1 flex min-h-0 overflow-hidden ${isDragOver ? 'ring-2 ring-inset ring-blue-500' : ''}`}>
            {/* LEFT COLUMN: Configuration Panel */}
            <div className="w-[460px] lg:w-[500px] border-r border-slate-200 overflow-y-auto bg-white shrink-0 divide-y divide-slate-200">
              {/* 1. Loaded Files / Sheets */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Documentos e Abas ({enabledSources.length}/{sources.length})
                  </span>
                  {sources.length > 1 && (
                    <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={usePerSourceMapping}
                        onChange={e => setUsePerSourceMapping(e.target.checked)}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Configurar colunas por aba</span>
                    </label>
                  )}
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {sources.map(src => {
                    const isEditingThis = usePerSourceMapping && activeSource?.id === src.id;
                    return (
                      <div
                        key={src.id}
                        onClick={() => usePerSourceMapping && setActiveEditSourceId(src.id)}
                        className={`px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                          usePerSourceMapping ? 'cursor-pointer' : ''
                        } ${isEditingThis ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50'}`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <input
                            type="checkbox"
                            checked={src.enabled}
                            onChange={e => {
                              e.stopPropagation();
                              handleToggleSource(src.id);
                            }}
                            onClick={e => e.stopPropagation()}
                            className="rounded border-slate-300 text-blue-600 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-slate-800 truncate">{src.fileName}</div>
                            <div className="text-[11px] text-slate-500 flex items-center gap-1.5 tabular-nums truncate">
                              <span>{src.sheetName}</span>
                              <span aria-hidden="true">·</span>
                              <span>{src.rows.length} linhas</span>
                              <span aria-hidden="true">·</span>
                              <span>{src.headers.length} col.</span>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleRemoveSource(src.id);
                          }}
                          className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                          title="Remover fonte"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. Construction Mode */}
              <div className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">Estrutura das Linhas</span>
                  {usePerSourceMapping && activeSource && (
                    <span className="text-[11px] text-blue-700 font-medium truncate max-w-[200px]">
                      Editando: {activeSource.sheetName}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: 'source-target', label: 'Origem → Destino' },
                      { id: 'single-entity', label: 'Entidade Única' },
                      { id: 'shared-column', label: 'Coluna em Comum' },
                    ] as Array<{ id: BatchImportMode; label: string }>
                  ).map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateEditingConfig(prev => ({ ...prev, mode: m.id }))}
                      className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        currentEditingConfig.mode === m.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Source Entity Configuration */}
              <div className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-800">
                    {currentEditingConfig.mode === 'source-target'
                      ? 'Entidade de Origem'
                      : 'Entidade Principal'}
                  </h4>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={currentEditingConfig.padDocumentZeros}
                      onChange={e =>
                        updateEditingConfig(prev => ({ ...prev, padDocumentZeros: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span>Completar zeros à esquerda (CPF/CNPJ)</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Coluna de ID Único (CPF/CNPJ/ID)
                    </label>
                    <select
                      value={currentEditingConfig.source.idColumn}
                      onChange={e => updateEntityCfg('source', { idColumn: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                    >
                      <option value="">-- Selecione --</option>
                      {availableHeaders.map(h => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Coluna de Rótulo / Nome
                    </label>
                    <select
                      value={currentEditingConfig.source.labelColumn}
                      onChange={e => updateEntityCfg('source', { labelColumn: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                    >
                      <option value="">Usar o próprio ID Único</option>
                      {availableHeaders.map(h => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Classificação (PF / PJ / Tipo)
                    </label>
                    <select
                      value={currentEditingConfig.source.typeRule}
                      onChange={e =>
                        updateEntityCfg('source', { typeRule: e.target.value as EntityTypeRule })
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                    >
                      {NODE_TYPE_RULE_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {currentEditingConfig.source.typeRule === 'from-column' ? (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Coluna de Tipo
                      </label>
                      <select
                        value={currentEditingConfig.source.typeColumn || ''}
                        onChange={e => updateEntityCfg('source', { typeColumn: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                      >
                        <option value="">-- Selecione --</option>
                        {availableHeaders.map(h => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="flex items-end pb-1.5">
                      <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={currentEditingConfig.source.includeDocumentDetail}
                          onChange={e =>
                            updateEntityCfg('source', { includeDocumentDetail: e.target.checked })
                          }
                          className="rounded border-slate-300 text-blue-600"
                        />
                        <span>Exibir CPF/CNPJ nos detalhes</span>
                      </label>
                    </div>
                  )}
                </div>

                <AttributeListEditor
                  title="Atributos e Ícones da Entidade"
                  headers={availableHeaders}
                  attributes={currentEditingConfig.source.attributes}
                  excludedColumns={[
                    currentEditingConfig.source.idColumn,
                    currentEditingConfig.source.labelColumn,
                  ].filter(Boolean)}
                  onChange={attrs => updateEntityCfg('source', { attributes: attrs })}
                />
              </div>

              {/* 4. Target Entity Configuration (when source-target) */}
              {currentEditingConfig.mode === 'source-target' && (
                <div className="p-4 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-800">Entidade de Destino</h4>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Coluna de ID Único (CPF/CNPJ/ID)
                      </label>
                      <select
                        value={currentEditingConfig.target.idColumn}
                        onChange={e => updateEntityCfg('target', { idColumn: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                      >
                        <option value="">-- Selecione --</option>
                        {availableHeaders.map(h => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Coluna de Rótulo / Nome
                      </label>
                      <select
                        value={currentEditingConfig.target.labelColumn}
                        onChange={e => updateEntityCfg('target', { labelColumn: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                      >
                        <option value="">Usar o próprio ID Único</option>
                        {availableHeaders.map(h => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Classificação (PF / PJ / Tipo)
                      </label>
                      <select
                        value={currentEditingConfig.target.typeRule}
                        onChange={e =>
                          updateEntityCfg('target', { typeRule: e.target.value as EntityTypeRule })
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                      >
                        {NODE_TYPE_RULE_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {currentEditingConfig.target.typeRule === 'from-column' ? (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Coluna de Tipo
                        </label>
                        <select
                          value={currentEditingConfig.target.typeColumn || ''}
                          onChange={e => updateEntityCfg('target', { typeColumn: e.target.value })}
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                        >
                          <option value="">-- Selecione --</option>
                          {availableHeaders.map(h => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div className="flex items-end pb-1.5">
                        <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={currentEditingConfig.target.includeDocumentDetail}
                            onChange={e =>
                              updateEntityCfg('target', { includeDocumentDetail: e.target.checked })
                            }
                            className="rounded border-slate-300 text-blue-600"
                          />
                          <span>Exibir CPF/CNPJ nos detalhes</span>
                        </label>
                      </div>
                    )}
                  </div>

                  <AttributeListEditor
                    title="Atributos e Ícones do Destino"
                    headers={availableHeaders}
                    attributes={currentEditingConfig.target.attributes}
                    excludedColumns={[
                      currentEditingConfig.target.idColumn,
                      currentEditingConfig.target.labelColumn,
                    ].filter(Boolean)}
                    onChange={attrs => updateEntityCfg('target', { attributes: attrs })}
                  />
                </div>
              )}

              {/* 5. Shared Column Configuration */}
              {currentEditingConfig.mode === 'shared-column' && (
                <div className="p-4 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-800">Ligação por Coluna em Comum</h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Coluna de Agrupamento
                      </label>
                      <select
                        value={currentEditingConfig.sharedLinkColumn}
                        onChange={e =>
                          updateEditingConfig(prev => ({
                            ...prev,
                            sharedLinkColumn: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                      >
                        {availableHeaders.map(h => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Forma de Ligação
                      </label>
                      <select
                        value={currentEditingConfig.sharedLinkStyle}
                        onChange={e =>
                          updateEditingConfig(prev => ({
                            ...prev,
                            sharedLinkStyle: e.target.value as 'hub-node' | 'direct-edges',
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                      >
                        <option value="hub-node">Criar nó central para o valor</option>
                        <option value="direct-edges">Conectar entidades diretamente</option>
                      </select>
                    </div>
                  </div>
                  {currentEditingConfig.sharedLinkStyle === 'hub-node' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Tipo do Nó Centralizador
                      </label>
                      <select
                        value={currentEditingConfig.sharedHubType}
                        onChange={e =>
                          updateEditingConfig(prev => ({
                            ...prev,
                            sharedHubType: e.target.value as NodeType,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                      >
                        <option value={NodeType.EVENT}>Evento / Processo</option>
                        <option value={NodeType.LOCATION}>Local / Endereço</option>
                        <option value={NodeType.ORGANIZATION}>Organização</option>
                        <option value={NodeType.GENERIC}>Genérico</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* 6. Edge / Connection Configuration */}
              {currentEditingConfig.mode !== 'single-entity' && (
                <div className="p-4 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-800">Configuração da Ligação</h4>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Origem do Rótulo da Ligação
                      </label>
                      <select
                        value={currentEditingConfig.edge.labelMode}
                        onChange={e =>
                          updateEditingConfig(prev => ({
                            ...prev,
                            edge: {
                              ...prev.edge,
                              labelMode: e.target.value as 'column' | 'fixed',
                            },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                      >
                        <option value="column">Coluna da planilha</option>
                        <option value="fixed">Texto fixo</option>
                      </select>
                    </div>

                    {currentEditingConfig.edge.labelMode === 'column' ? (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Coluna do Rótulo
                        </label>
                        <select
                          value={currentEditingConfig.edge.labelColumn || ''}
                          onChange={e =>
                            updateEditingConfig(prev => ({
                              ...prev,
                              edge: { ...prev.edge, labelColumn: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                        >
                          <option value="">-- Usar texto padrão --</option>
                          {availableHeaders.map(h => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Rótulo da Conexão
                        </label>
                        <input
                          type="text"
                          value={currentEditingConfig.edge.fixedLabel}
                          onChange={e =>
                            updateEditingConfig(prev => ({
                              ...prev,
                              edge: { ...prev.edge, fixedLabel: e.target.value },
                            }))
                          }
                          placeholder="Ex: Transferiu para, Sócio de..."
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Direção</label>
                      <div className="flex bg-slate-100 p-0.5 rounded-lg">
                        <button
                          type="button"
                          onClick={() =>
                            updateEditingConfig(prev => ({
                              ...prev,
                              edge: { ...prev.edge, direction: 'uni' },
                            }))
                          }
                          className={`flex-1 py-1 flex justify-center rounded ${
                            currentEditingConfig.edge.direction === 'uni'
                              ? 'bg-white shadow-xs text-blue-600'
                              : 'text-slate-500'
                          }`}
                          title="Unidirecional"
                        >
                          <ArrowRight size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateEditingConfig(prev => ({
                              ...prev,
                              edge: { ...prev.edge, direction: 'bi' },
                            }))
                          }
                          className={`flex-1 py-1 flex justify-center rounded ${
                            currentEditingConfig.edge.direction === 'bi'
                              ? 'bg-white shadow-xs text-blue-600'
                              : 'text-slate-500'
                          }`}
                          title="Bidirecional"
                        >
                          <ArrowLeftRight size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateEditingConfig(prev => ({
                              ...prev,
                              edge: { ...prev.edge, direction: 'none' },
                            }))
                          }
                          className={`flex-1 py-1 flex justify-center rounded ${
                            currentEditingConfig.edge.direction === 'none'
                              ? 'bg-white shadow-xs text-blue-600'
                              : 'text-slate-500'
                          }`}
                          title="Sem seta"
                        >
                          <Minus size={14} />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Estilo</label>
                      <div className="flex bg-slate-100 p-0.5 rounded-lg">
                        <button
                          type="button"
                          onClick={() =>
                            updateEditingConfig(prev => ({
                              ...prev,
                              edge: { ...prev.edge, style: 'solid' },
                            }))
                          }
                          className={`flex-1 py-1 flex justify-center rounded ${
                            currentEditingConfig.edge.style === 'solid'
                              ? 'bg-white shadow-xs text-blue-600'
                              : 'text-slate-500'
                          }`}
                          title="Linha sólida"
                        >
                          <AlignJustify size={14} className="rotate-90" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateEditingConfig(prev => ({
                              ...prev,
                              edge: { ...prev.edge, style: 'dashed' },
                            }))
                          }
                          className={`flex-1 py-1 flex justify-center rounded ${
                            currentEditingConfig.edge.style === 'dashed'
                              ? 'bg-white shadow-xs text-blue-600'
                              : 'text-slate-500'
                          }`}
                          title="Linha tracejada"
                        >
                          <MoreHorizontal size={14} />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">Cor</label>
                      <div className="flex items-center gap-1 pt-1">
                        {EDGE_COLORS.map(c => (
                          <button
                            key={c}
                            type="button"
                            onClick={() =>
                              updateEditingConfig(prev => ({
                                ...prev,
                                edge: { ...prev.edge, color: c },
                              }))
                            }
                            className={`w-4 h-4 rounded-full border ${
                              currentEditingConfig.edge.color === c
                                ? 'ring-2 ring-offset-1 ring-slate-500 scale-110'
                                : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {currentEditingConfig.edge.direction === 'uni' &&
                    !(currentEditingConfig.mode === 'shared-column' && currentEditingConfig.sharedLinkStyle === 'direct-edges') && (
                    <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-semibold text-slate-700">
                          Regra de Direção da Seta (Unidirecional)
                        </label>
                        {activeDirectionCondition.mode === 'text-match' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDirectionCondition({
                                forwardValues: 'C, Crédito, Entrada',
                                reverseValues: 'D, Débito, Saída',
                              })
                            }
                            className="text-[10px] font-medium text-blue-600 hover:text-blue-700 hover:underline"
                          >
                            Padrão C / D
                          </button>
                        )}
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Critério para definir sentido da seta
                        </label>
                        <select
                          value={activeDirectionCondition.mode}
                          onChange={e =>
                            updateDirectionCondition({
                              mode: e.target.value as EdgeDirectionConditionMode,
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                        >
                          <option value="fixed">Sempre Origem → Destino (Fixa)</option>
                          <option value="text-match">Por texto ou código em coluna (ex: C / Crédito vs D / Débito)</option>
                          <option value="numeric-sign">Por sinal numérico em coluna (+ positivo / - negativo)</option>
                        </select>
                      </div>

                      {activeDirectionCondition.mode === 'text-match' && (
                        <div className="space-y-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Coluna analisada
                            </label>
                            <select
                              value={activeDirectionCondition.column}
                              onChange={e => updateDirectionCondition({ column: e.target.value })}
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                            >
                              <option value="">-- Selecione uma coluna --</option>
                              {availableHeaders.map(h => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Seta Origem → Destino se for:
                              </label>
                              <input
                                type="text"
                                value={activeDirectionCondition.forwardValues}
                                onChange={e => updateDirectionCondition({ forwardValues: e.target.value })}
                                placeholder="Ex: C, Crédito, Entrada"
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Seta Destino → Origem se for:
                              </label>
                              <input
                                type="text"
                                value={activeDirectionCondition.reverseValues}
                                onChange={e => updateDirectionCondition({ reverseValues: e.target.value })}
                                placeholder="Ex: D, Débito, Saída"
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Se nenhum termo corresponder ou estiver vazio
                            </label>
                            <select
                              value={activeDirectionCondition.fallbackDirection}
                              onChange={e =>
                                updateDirectionCondition({
                                  fallbackDirection: e.target.value as 'forward' | 'reverse',
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                            >
                              <option value="forward">Manter Origem → Destino</option>
                              <option value="reverse">Inverter (Destino → Origem)</option>
                            </select>
                          </div>
                        </div>
                      )}

                      {activeDirectionCondition.mode === 'numeric-sign' && (
                        <div className="space-y-2">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Coluna de valor numérico
                            </label>
                            <select
                              value={activeDirectionCondition.column}
                              onChange={e => updateDirectionCondition({ column: e.target.value })}
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                            >
                              <option value="">-- Selecione a coluna numérica --</option>
                              {availableHeaders.map(h => (
                                <option key={h} value={h}>
                                  {h}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Direção conforme o sinal
                            </label>
                            <select
                              value={activeDirectionCondition.positiveDirection}
                              onChange={e =>
                                updateDirectionCondition({
                                  positiveDirection: e.target.value as 'forward' | 'reverse',
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                            >
                              <option value="forward">
                                Positivo (+): Origem → Destino · Negativo (-): Destino → Origem
                              </option>
                              <option value="reverse">
                                Negativo (-): Origem → Destino · Positivo (+): Destino → Origem
                              </option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Se o valor for zero ou não numérico
                            </label>
                            <select
                              value={activeDirectionCondition.fallbackDirection}
                              onChange={e =>
                                updateDirectionCondition({
                                  fallbackDirection: e.target.value as 'forward' | 'reverse',
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                            >
                              <option value="forward">Manter Origem → Destino</option>
                              <option value="reverse">Inverter (Destino → Origem)</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <AttributeListEditor
                    title="Atributos e Ícones da Conexão"
                    headers={availableHeaders}
                    attributes={currentEditingConfig.edge.attributes}
                    excludedColumns={[]}
                    onChange={attrs =>
                      updateEditingConfig(prev => ({
                        ...prev,
                        edge: { ...prev.edge, attributes: attrs },
                      }))
                    }
                  />
                </div>
              )}

              {/* 7. Merge, Duplicate Edges & Layout Rules */}
              <div className="p-4 space-y-3 bg-slate-50/40">
                <h4 className="text-xs font-semibold text-slate-800">
                  Regras de Consolidação e Layout
                </h4>

                <div className="space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Quando o ID Único já existir no canvas
                    </label>
                    <select
                      value={config.conflictStrategy}
                      onChange={e =>
                        setConfig(prev => ({
                          ...prev,
                          conflictStrategy: e.target.value as ConflictStrategy,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                    >
                      <option value="merge">Mesclar atributos no nó existente</option>
                      <option value="replace-matching">Substituir nós correspondentes</option>
                      <option value="clear-all">Limpar o canvas antes de importar</option>
                    </select>
                  </div>

                  {currentEditingConfig.mode !== 'single-entity' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Ligações repetidas entre mesmo par
                        </label>
                        <select
                          value={config.duplicateEdgeStrategy}
                          onChange={e =>
                            setConfig(prev => ({
                              ...prev,
                              duplicateEdgeStrategy: e.target.value as DuplicateEdgeStrategy,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                        >
                          <option value="aggregate">Agrupar (contagem / soma)</option>
                          <option value="separate">Criar conexões separadas</option>
                          <option value="first-only">Manter apenas a 1ª ocorrência</option>
                        </select>
                      </div>

                      {config.duplicateEdgeStrategy === 'aggregate' && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Coluna numérica p/ somar (opcional)
                          </label>
                          <select
                            value={config.aggregateSumColumn || ''}
                            onChange={e =>
                              setConfig(prev => ({ ...prev, aggregateSumColumn: e.target.value }))
                            }
                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                          >
                            <option value="">Apenas contar ocorrências</option>
                            {availableHeaders.map(h => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Organização automática após gerar
                    </label>
                    <select
                      value={config.postLayout}
                      onChange={e =>
                        setConfig(prev => ({
                          ...prev,
                          postLayout: e.target.value as BatchMappingConfig['postLayout'],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg outline-none focus:border-blue-500"
                    >
                      <option value="no-cross">Sem Cruzamentos (Recomendado)</option>
                      <option value="hierarchical">Hierárquico (Empresas / Pessoas)</option>
                      <option value="grid">Grade</option>
                      <option value="circle">Circular</option>
                      <option value="star">Estrela</option>
                      <option value="keep">Manter posições existentes</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Live Metrics & Tabular Preview */}
            <div className="flex-1 flex flex-col min-w-0 bg-slate-50/50">
              {/* 4-column Clean Quantitative Strip */}
              <div className="grid grid-cols-4 divide-x divide-slate-200 border-b border-slate-200 bg-white shrink-0">
                <div className="px-4 py-3">
                  <div className="text-[11px] text-slate-500">
                    {previewResult?.stats.isSampledPreview ? 'Entidades (Amostra)' : 'Entidades Únicas'}
                  </div>
                  <div className="text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                    {previewResult?.consolidatedEntities.length ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {previewResult?.stats.createdNodes ?? 0} novas · {previewResult?.stats.mergedNodes ?? 0} mescladas
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-slate-500">Pessoa Física (PF)</div>
                  <div className="text-lg font-semibold text-blue-700 tabular-nums mt-0.5">
                    {previewResult?.stats.pfCount ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400">CPF detectado</div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-slate-500">Pessoa Jurídica (PJ)</div>
                  <div className="text-lg font-semibold text-purple-700 tabular-nums mt-0.5">
                    {previewResult?.stats.pjCount ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400">CNPJ detectado</div>
                </div>
                <div className="px-4 py-3">
                  <div className="text-[11px] text-slate-500">Conexões na Prévia</div>
                  <div className="text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                    {previewResult?.stats.createdEdges ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {previewResult?.stats.isSampledPreview
                      ? `Amostra ${previewResult.stats.totalRowsRead}/${previewResult.stats.totalSourceRows} linhas`
                      : `${previewResult?.stats.totalSourceRows ?? 0} linhas totais`}
                  </div>
                </div>
              </div>

              {/* Preview Controls Bar */}
              <div className="px-4 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('rows')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      previewTab === 'rows'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Prévia das Linhas
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('entities')}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      previewTab === 'entities'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Entidades Consolidadas ({previewResult?.consolidatedEntities.length ?? 0})
                  </button>
                </div>

                <div className="relative w-60">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={e => setPreviewSearch(e.target.value)}
                    placeholder="Filtrar CPF, CNPJ ou nome..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:bg-white focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Preview Table */}
              <div className="flex-1 overflow-auto">
                {enabledSources.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 p-6">
                    Marque ao menos uma planilha ou aba na lista à esquerda para visualizar a prévia.
                  </div>
                ) : previewTab === 'rows' ? (
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 z-10">
                      <tr>
                        <th className="px-3 py-2 w-12 text-right">#</th>
                        <th className="px-3 py-2">Origem / Entidade</th>
                        <th className="px-3 py-2">Tipo Detectado</th>
                        {config.mode !== 'single-entity' && (
                          <>
                            <th className="px-3 py-2">Ligação</th>
                            <th className="px-3 py-2">Destino</th>
                            <th className="px-3 py-2">Tipo Destino</th>
                          </>
                        )}
                        <th className="px-3 py-2 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white text-xs">
                      {filteredPreviewRows.map((row, i) => {
                        const srcBadge = getNodeTypeBadge(row.sourceNodeType, row.sourceKind);
                        const tgtBadge = row.targetNodeType
                          ? getNodeTypeBadge(row.targetNodeType, row.targetKind)
                          : null;
                        return (
                          <tr key={`${row.rowIndex}-${i}`} className="hover:bg-slate-50 h-10">
                            <td className="px-3 py-1.5 text-right text-slate-400 font-mono tabular-nums">
                              {row.rowIndex}
                            </td>
                            <td className="px-3 py-1.5 max-w-[200px]">
                              <div className="font-medium text-slate-800 truncate">{row.sourceLabel}</div>
                              {row.sourceIdRaw && row.sourceIdRaw !== row.sourceLabel && (
                                <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                                  {row.sourceIdRaw}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-1.5 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1.5 font-medium ${srcBadge.textClass}`}>
                                {srcBadge.icon}
                                <span>{srcBadge.label}</span>
                              </span>
                            </td>
                            {config.mode !== 'single-entity' && (
                              <>
                                <td className="px-3 py-1.5 text-slate-600 max-w-[165px]">
                                  <div className="flex items-center gap-1.5 truncate">
                                    {typeof row.flowReversed === 'boolean' && (
                                      row.flowReversed ? (
                                        <span
                                          title="Direção invertida pela condição (Destino → Origem)"
                                          className="inline-flex items-center justify-center w-4 h-4 rounded bg-amber-50 text-amber-700 border border-amber-200 shrink-0"
                                        >
                                          <ArrowLeft size={11} />
                                        </span>
                                      ) : (
                                        <span
                                          title="Direção padrão (Origem → Destino)"
                                          className="inline-flex items-center justify-center w-4 h-4 rounded bg-slate-100 text-slate-500 shrink-0"
                                        >
                                          <ArrowRight size={11} />
                                        </span>
                                      )
                                    )}
                                    <span className="truncate">{row.edgeLabel || '—'}</span>
                                  </div>
                                </td>
                                <td className="px-3 py-1.5 max-w-[200px]">
                                  <div className="font-medium text-slate-800 truncate">
                                    {row.targetLabel || '—'}
                                  </div>
                                  {row.targetIdRaw && row.targetIdRaw !== row.targetLabel && (
                                    <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                                      {row.targetIdRaw}
                                    </div>
                                  )}
                                </td>
                                <td className="px-3 py-1.5 whitespace-nowrap">
                                  {tgtBadge ? (
                                    <span className={`inline-flex items-center gap-1.5 font-medium ${tgtBadge.textClass}`}>
                                      {tgtBadge.icon}
                                      <span>{tgtBadge.label}</span>
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                              </>
                            )}
                            <td className="px-3 py-1.5 text-right whitespace-nowrap">
                              <span
                                className={`text-[11px] font-medium ${
                                  row.status === 'skipped'
                                    ? 'text-red-600'
                                    : row.status === 'merged'
                                    ? 'text-amber-700'
                                    : row.status === 'replaced'
                                    ? 'text-blue-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {row.status === 'skipped'
                                  ? row.note || 'Ignorada'
                                  : row.status === 'merged'
                                  ? 'Mesclar'
                                  : row.status === 'replaced'
                                  ? 'Substituir'
                                  : 'Nova'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredPreviewRows.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-400 text-xs">
                            Nenhuma linha encontrada para os critérios atuais.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 z-10">
                      <tr>
                        <th className="px-3 py-2">Entidade</th>
                        <th className="px-3 py-2">ID Único Canônico</th>
                        <th className="px-3 py-2">Classificação</th>
                        <th className="px-3 py-2 text-right">Menções</th>
                        <th className="px-3 py-2 text-right">Atributos</th>
                        <th className="px-3 py-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white text-xs">
                      {visibleEntities.map(ent => {
                        const badge = getNodeTypeBadge(ent.nodeType, ent.kind);
                        return (
                          <tr key={ent.canonicalId} className="hover:bg-slate-50 h-10">
                            <td className="px-3 py-1.5 font-medium text-slate-800 max-w-[220px] truncate">
                              {ent.label}
                            </td>
                            <td className="px-3 py-1.5 font-mono tabular-nums text-[11px] text-slate-500">
                              {ent.canonicalId}
                            </td>
                            <td className="px-3 py-1.5 whitespace-nowrap">
                              <span className={`inline-flex items-center gap-1.5 font-medium ${badge.textClass}`}>
                                {badge.icon}
                                <span>{badge.label}</span>
                              </span>
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-700">
                              {ent.mentions}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-600">
                              {ent.attributesCount}
                            </td>
                            <td className="px-3 py-1.5 text-right whitespace-nowrap">
                              <span
                                className={`text-[11px] font-medium ${
                                  ent.status === 'merged'
                                    ? 'text-amber-700'
                                    : ent.status === 'replaced'
                                    ? 'text-blue-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {ent.status === 'merged'
                                  ? 'Mesclada'
                                  : ent.status === 'replaced'
                                  ? 'Substituída'
                                  : 'Nova'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredEntities.length > 120 && (
                        <tr>
                          <td colSpan={6} className="px-3 py-2 text-center text-[11px] text-slate-500 bg-slate-50">
                            Exibindo 120 de {filteredEntities.length} entidades da amostra — use o campo de busca para filtrar.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-white flex items-center justify-between gap-4 shrink-0">
          <div className="text-xs text-slate-500">
            {isGenerating && generateProgress ? (
              <span className="text-blue-700 font-medium tabular-nums inline-flex items-center gap-2">
                <Loader2 size={14} className="animate-spin" />
                Processando {generateProgress.processed.toLocaleString('pt-BR')} de{' '}
                {generateProgress.total.toLocaleString('pt-BR')} linhas...
              </span>
            ) : existingNodes.length > 0 && config.conflictStrategy === 'clear-all' ? (
              <span className="text-amber-700 font-medium inline-flex items-center gap-1.5">
                <AlertTriangle size={14} /> Atenção: os {existingNodes.length} nós atuais do canvas serão substituídos.
              </span>
            ) : previewResult && previewResult.stats.skippedRows > 0 ? (
              <span className="tabular-nums">
                {previewResult.stats.skippedRows} linha(s) ignorada(s) por ID vazio na amostra.
              </span>
            ) : (
              <span>As entidades com o mesmo CPF, CNPJ ou ID único serão consolidadas automaticamente.</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isGenerating}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!canSubmit}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shadow-xs"
            >
              {isGenerating ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Gerando...</span>
                </>
              ) : (
                <>
                  <Check size={15} />
                  <span>Gerar Grafo em Lote</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SpreadsheetBatchModal;
