import React, { useState, useMemo, useRef, useEffect, useDeferredValue } from 'react';
import {
  Search,
  X,
  ChevronUp,
  ChevronDown,
  User,
  Building,
  MapPin,
  Calendar,
  Square,
  StickyNote,
  Image as ImageIcon,
  CheckSquare,
  Crosshair
} from 'lucide-react';
import { NodeData, NodeType } from '../types';

interface EntitySearchBarProps {
  isOpen: boolean;
  nodes: NodeData[];
  nodeDegreeMap: Record<string, number>;
  onClose: () => void;
  onFocusNode: (nodeId: string) => void;
  onSelectNodes: (nodeIds: string[]) => void;
  isRibbonCollapsed?: boolean;
}

type TypeFilter = 'ALL' | NodeType;

interface MatchedEntity {
  node: NodeData;
  matchedField?: string;
  degree: number;
}

const NODE_TYPE_LABELS: Record<NodeType, string> = {
  [NodeType.PERSON]: 'Pessoa',
  [NodeType.ORGANIZATION]: 'Organização',
  [NodeType.LOCATION]: 'Local',
  [NodeType.EVENT]: 'Evento',
  [NodeType.GENERIC]: 'Genérico',
  [NodeType.IMAGE]: 'Imagem',
  [NodeType.POSTIT]: 'Post-it',
};

const FILTER_OPTIONS: Array<{ id: TypeFilter; label: string }> = [
  { id: 'ALL', label: 'Todos' },
  { id: NodeType.PERSON, label: 'Pessoas' },
  { id: NodeType.ORGANIZATION, label: 'Organizações' },
  { id: NodeType.LOCATION, label: 'Locais' },
  { id: NodeType.EVENT, label: 'Eventos' },
  { id: NodeType.GENERIC, label: 'Genéricos' },
];

const renderEntityTypeIcon = (type: NodeType) => {
  switch (type) {
    case NodeType.PERSON:
      return <User size={15} className="text-blue-600 shrink-0" />;
    case NodeType.ORGANIZATION:
      return <Building size={15} className="text-purple-600 shrink-0" />;
    case NodeType.LOCATION:
      return <MapPin size={15} className="text-emerald-600 shrink-0" />;
    case NodeType.EVENT:
      return <Calendar size={15} className="text-orange-600 shrink-0" />;
    case NodeType.IMAGE:
      return <ImageIcon size={15} className="text-pink-600 shrink-0" />;
    case NodeType.POSTIT:
      return <StickyNote size={15} className="text-amber-600 shrink-0" />;
    default:
      return <Square size={15} className="text-slate-500 shrink-0" />;
  }
};

const MAX_RENDERED_RESULTS = 80;

const EntitySearchBar: React.FC<EntitySearchBarProps> = ({
  isOpen,
  nodes,
  nodeDegreeMap,
  onClose,
  onFocusNode,
  onSelectNodes,
  isRibbonCollapsed = false,
}) => {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    if (isOpen) {
      const id = requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [isOpen]);

  const matches = useMemo<MatchedEntity[]>(() => {
    if (!isOpen) return [];
    const trimmed = deferredQuery.trim().toLowerCase();
    const digitsQuery = trimmed.replace(/\D/g, '');
    const useDigits = digitsQuery.length >= 3;

    const results: MatchedEntity[] = [];

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (typeFilter !== 'ALL' && node.type !== typeFilter) continue;

      const degree = nodeDegreeMap[node.id] || 0;

      if (!trimmed) {
        results.push({ node, degree });
        continue;
      }

      const labelLower = (node.label || '').toLowerCase();
      if (labelLower.includes(trimmed)) {
        results.push({ node, degree });
        continue;
      }

      if (node.externalId) {
        const extLower = node.externalId.toLowerCase();
        if (extLower.includes(trimmed) || (useDigits && node.externalId.replace(/\D/g, '').includes(digitsQuery))) {
          results.push({ node, matchedField: `ID: ${node.externalId}`, degree });
          continue;
        }
      }

      if (node.noteText && node.noteText.toLowerCase().includes(trimmed)) {
        results.push({ node, matchedField: node.noteText, degree });
        continue;
      }

      const details = node.details || [];
      let matchedDetail: string | undefined;
      for (let dIdx = 0; dIdx < details.length; dIdx++) {
        const val = details[dIdx].value || '';
        const valLower = val.toLowerCase();
        if (valLower.includes(trimmed) || (useDigits && val.replace(/\D/g, '').includes(digitsQuery))) {
          matchedDetail = val;
          break;
        }
      }

      if (matchedDetail) {
        results.push({ node, matchedField: matchedDetail, degree });
      }
    }

    // Sort: exact/prefix label match first, then higher connection degree, then alphabetical
    results.sort((a, b) => {
      if (trimmed) {
        const aLabel = (a.node.label || '').toLowerCase();
        const bLabel = (b.node.label || '').toLowerCase();
        const aStarts = aLabel.startsWith(trimmed) ? 1 : 0;
        const bStarts = bLabel.startsWith(trimmed) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
      }
      if (b.degree !== a.degree) return b.degree - a.degree;
      return (a.node.label || '').localeCompare(b.node.label || '', 'pt-BR');
    });

    return results;
  }, [isOpen, nodes, nodeDegreeMap, deferredQuery, typeFilter]);

  useEffect(() => {
    setActiveIndex(0);
  }, [deferredQuery, typeFilter, isOpen]);

  const visibleMatches = useMemo(() => matches.slice(0, MAX_RENDERED_RESULTS), [matches]);

  useEffect(() => {
    if (!listRef.current) return;
    const activeRow = listRef.current.querySelector<HTMLElement>(`[data-result-index="${activeIndex}"]`);
    if (activeRow) {
      activeRow.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  if (!isOpen) return null;

  const totalMatches = matches.length;
  const clampedIndex = totalMatches > 0 ? Math.min(activeIndex, totalMatches - 1) : 0;

  const handleJumpToIndex = (idx: number) => {
    if (totalMatches === 0) return;
    const normalizedIdx = ((idx % totalMatches) + totalMatches) % totalMatches;
    setActiveIndex(normalizedIdx);
    const target = matches[normalizedIdx];
    if (target) {
      onFocusNode(target.node.id);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalMatches > 0) {
        const nextIdx = (clampedIndex + 1) % Math.min(totalMatches, MAX_RENDERED_RESULTS);
        setActiveIndex(nextIdx);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalMatches > 0) {
        const cap = Math.min(totalMatches, MAX_RENDERED_RESULTS);
        const prevIdx = (clampedIndex - 1 + cap) % cap;
        setActiveIndex(prevIdx);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (totalMatches > 0) {
        if (e.shiftKey) {
          handleJumpToIndex(clampedIndex - 1);
        } else {
          const target = matches[clampedIndex];
          if (target) {
            onFocusNode(target.node.id);
            if (totalMatches > 1) {
              setActiveIndex((clampedIndex + 1) % totalMatches);
            }
          }
        }
      }
    }
  };

  const handleSelectAllMatches = () => {
    if (matches.length === 0) return;
    onSelectNodes(matches.map(m => m.node.id));
    if (matches[0]) {
      // Keep selection of all matches while panning to the first match?
      // Focus first without overwriting multi-selection: call onFocusNode only for single item,
      // or select all directly so user can move/delete/inspect the batch.
    }
  };

  return (
    <div
      className={`fixed ${isRibbonCollapsed ? 'top-[52px]' : 'top-[130px]'} left-1/2 -translate-x-1/2 z-50 w-[min(92vw,580px)] bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden export-exclude`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Top Search Input Row */}
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-100">
        <Search size={17} className="text-slate-400 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleInputKeyDown}
          placeholder="Pesquisar entidade por nome, CPF, CNPJ, ID ou atributo..."
          className="flex-1 min-w-0 text-sm text-slate-800 placeholder:text-slate-400 bg-transparent outline-none"
          aria-label="Pesquisar entidade no grafo"
        />

        {nodes.length > 0 && (
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
            {totalMatches === 0
              ? '0 resultados'
              : `${clampedIndex + 1} de ${totalMatches}`}
          </span>
        )}

        <div className="flex items-center gap-0.5 border-l border-slate-200 pl-2 shrink-0">
          <button
            type="button"
            onClick={() => handleJumpToIndex(clampedIndex - 1)}
            disabled={totalMatches === 0}
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none transition-colors"
            title="Resultado anterior (Shift+Enter)"
          >
            <ChevronUp size={15} />
          </button>
          <button
            type="button"
            onClick={() => handleJumpToIndex(clampedIndex + 1)}
            disabled={totalMatches === 0}
            className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-35 disabled:pointer-events-none transition-colors"
            title="Próximo resultado (Enter)"
          >
            <ChevronDown size={15} />
          </button>
        </div>

        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 px-1.5 py-1 rounded hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Limpar
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
          title="Fechar pesquisa (Esc)"
        >
          <X size={16} />
        </button>
      </div>

      {/* Type Filter Strip & Batch Select Action */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-50/80 border-b border-slate-100">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {FILTER_OPTIONS.map((opt) => {
            const isActive = typeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypeFilter(opt.id)}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white text-slate-900 border border-slate-200 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {totalMatches > 1 && (
          <button
            type="button"
            onClick={handleSelectAllMatches}
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            title="Selecionar todas as entidades encontradas no canvas"
          >
            <CheckSquare size={13} />
            <span className="tabular-nums">Selecionar {totalMatches}</span>
          </button>
        )}
      </div>

      {/* Results List */}
      <div ref={listRef} className="max-h-64 overflow-y-auto divide-y divide-slate-100">
        {nodes.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-slate-500">
            Nenhuma entidade no canvas ainda. Adicione nós ou importe uma planilha para pesquisar.
          </div>
        ) : visibleMatches.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <span>
              Nenhuma entidade encontrada para{' '}
              <strong className="font-semibold text-slate-700">“{query.trim()}”</strong>.
            </span>
            {(query || typeFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setTypeFilter('ALL');
                  inputRef.current?.focus();
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          visibleMatches.map((item, idx) => {
            const isHighlighted = idx === clampedIndex;
            const typeLabel = NODE_TYPE_LABELS[item.node.type] || 'Entidade';
            const displayLabel = item.node.label?.trim() || 'Entidade sem nome';

            return (
              <button
                key={item.node.id}
                type="button"
                data-result-index={idx}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => handleJumpToIndex(idx)}
                className={`w-full px-3 py-2 text-left flex items-center justify-between gap-3 transition-colors ${
                  isHighlighted ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {renderEntityTypeIcon(item.node.type)}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-800 truncate">
                      {displayLabel}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                      <span>{typeLabel}</span>
                      {item.matchedField && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate text-slate-600">{item.matchedField}</span>
                        </>
                      )}
                      {!item.matchedField && item.node.externalId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate font-mono text-[10px] text-slate-500">
                            {item.node.externalId}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 text-[11px] text-slate-500 tabular-nums">
                  <span>
                    {item.degree} {item.degree === 1 ? 'conexão' : 'conexões'}
                  </span>
                  <Crosshair
                    size={13}
                    className={isHighlighted ? 'text-blue-600' : 'text-slate-300'}
                  />
                </div>
              </button>
            );
          })
        )}

        {totalMatches > MAX_RENDERED_RESULTS && (
          <div className="px-3 py-2 text-[11px] text-slate-500 bg-slate-50 text-center tabular-nums">
            Exibindo os primeiros {MAX_RENDERED_RESULTS} de {totalMatches} resultados. Refine a busca para filtrar.
          </div>
        )}
      </div>
    </div>
  );
};

export default EntitySearchBar;
