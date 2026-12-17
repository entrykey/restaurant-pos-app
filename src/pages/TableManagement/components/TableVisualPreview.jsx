import React, { useRef, useState } from 'react';
import { useTheme } from '../../../context/ThemeContext';
import { Box, Layers, RotateCcw } from 'lucide-react';

const LONG_SEAT_TYPES = new Set(['Sofa', 'Booth', 'Bench', 'Picnic Table']);

const renderSeatElement = (seatingType, x, y, angleDeg, idx, isMixed, dragHandlers = null) => {
    const type = isMixed ? (idx % 2 === 0 ? 'Chair' : 'Stool') : seatingType;
    const label = `S${idx + 1}`;
    const interactiveProps = dragHandlers
        ? {
            onPointerDown: (e) => dragHandlers.onStart(e, idx),
            style: { cursor: 'grab' },
        }
        : undefined;

    if (type === 'Stool') {
        return (
            <g key={idx} transform={`translate(${x}, ${y})`} {...interactiveProps}>
                <circle r="10" fill="#eef2ff" stroke="#4f46e5" strokeWidth="1.75" />
                <text y="3.5" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#4338ca" className="pointer-events-none">
                    {label}
                </text>
            </g>
        );
    }

    if (type === 'Floor Cushion') {
        return (
            <g key={idx} transform={`translate(${x}, ${y})`} {...interactiveProps}>
                <g transform={`rotate(${angleDeg})`}>
                    <rect x="-12" y="-10" width="24" height="20" rx="5" fill="#fef3c7" stroke="#d97706" strokeWidth="1.5" />
                </g>
                <text y="3" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#92400e" className="pointer-events-none">
                    {label}
                </text>
            </g>
        );
    }

    // Default: Chair / Desk
    return (
        <g key={idx} transform={`translate(${x}, ${y})`} {...interactiveProps}>
            <g transform={`rotate(${angleDeg})`}>
                <rect x="-10" y="-8" width="20" height="16" rx="4.5" fill="#ffffff" stroke="#4f46e5" strokeWidth="1.6" />
                <rect x="-8" y="-11" width="16" height="3.5" rx="1.75" fill="#4f46e5" />
            </g>
            <text y="3.5" textAnchor="middle" fontSize="7.5" fontWeight="800" fill="#312e81" className="pointer-events-none">
                {label}
            </text>
        </g>
    );
};

/**
 * Render one continuous long seat (Sofa, Booth, Bench, Picnic Table)
 * with individual seat markers (S1, S2, ...) spaced evenly along it.
 */
const renderLongSeatGroup = (seatingType, shape, count) => {
    const n = Math.max(1, Math.min(16, count));
    const isCushioned = seatingType === 'Sofa' || seatingType === 'Booth';
    const fill = isCushioned ? '#e0e7ff' : '#cbd5e1';
    const stroke = isCushioned ? '#4f46e5' : '#64748b';
    const backFill = isCushioned ? '#4f46e5' : '#475569';
    const textFill = isCushioned ? '#312e81' : '#1e293b';

    const topCount = n === 1 ? 1 : Math.ceil(n / 2);
    const bottomCount = n === 1 ? 0 : Math.floor(n / 2);

    const barWidth = shape === 'Square' ? 92 : 134;
    const barX = 140 - barWidth / 2;
    const topY = shape === 'Square' ? 22 : 28;
    const bottomY = shape === 'Square' ? 138 : 130;

    const renderSeatsOnBar = (barCount, yCenter, startIndex) => {
        const els = [];
        for (let i = 0; i < barCount; i++) {
            const sx = barCount === 1 ? 140 : barX + ((i + 0.5) * barWidth) / barCount;
            els.push(
                <text
                    key={`ls-${startIndex + i}`}
                    x={sx}
                    y={yCenter + 3}
                    textAnchor="middle"
                    fontSize="8"
                    fontWeight="800"
                    fill={textFill}
                >
                    S{startIndex + i + 1}
                </text>
            );
            if (i > 0) {
                const divX = barX + (i * barWidth) / barCount;
                els.push(
                    <line
                        key={`div-${startIndex + i}`}
                        x1={divX}
                        y1={yCenter - 7}
                        x2={divX}
                        y2={yCenter + 7}
                        stroke={stroke}
                        strokeOpacity="0.35"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                    />
                );
            }
        }
        return els;
    };

    return (
        <g>
            {topCount > 0 && (
                <g>
                    <rect x={barX} y={topY} width={barWidth} height="22" rx="8" fill={fill} stroke={stroke} strokeWidth="1.6" />
                    {isCushioned && (
                        <rect x={barX + 2} y={topY - 4} width={barWidth - 4} height="6" rx="3" fill={backFill} />
                    )}
                    {renderSeatsOnBar(topCount, topY + 11, 0)}
                </g>
            )}
            {bottomCount > 0 && (
                <g>
                    <rect x={barX} y={bottomY} width={barWidth} height="22" rx="8" fill={fill} stroke={stroke} strokeWidth="1.6" />
                    {isCushioned && (
                        <rect x={barX + 2} y={bottomY + 20} width={barWidth - 4} height="6" rx="3" fill={backFill} />
                    )}
                    {renderSeatsOnBar(bottomCount, bottomY + 11, topCount)}
                </g>
            )}
        </g>
    );
};

export const getDefaultSeatPositions = (shape, seatingType, count) => {
    const seats = [];
    const n = Math.max(1, Math.min(16, count));

    if (seatingType === 'Desk') {
        const span = Math.min(110, Math.max(48, n * 24));
        for (let i = 0; i < n; i++) {
            const x = n === 1 ? 140 : 140 - span / 2 + (i * span) / (n - 1);
            seats.push({ seatNumber: i + 1, x, y: 136, angle: 180 });
        }
        return seats;
    }

    if (shape === 'Round' || shape === 'Oval' || shape === 'Hexagonal') {
        const rx = shape === 'Oval' ? 78 : 54;
        const ry = shape === 'Oval' ? 48 : 54;
        for (let i = 0; i < n; i++) {
            const rad = (i / n) * Math.PI * 2 - Math.PI / 2;
            const x = Math.round(140 + rx * Math.cos(rad));
            const y = Math.round(90 + ry * Math.sin(rad));
            const angle = Math.round((rad * 180) / Math.PI + 90);
            seats.push({ seatNumber: i + 1, x, y, angle });
        }
        return seats;
    }

    if (shape === 'Semicircular') {
        for (let i = 0; i < n; i++) {
            const t = n === 1 ? 0.5 : i / (n - 1);
            const rad = Math.PI + t * Math.PI;
            const x = Math.round(140 + 78 * Math.cos(rad));
            const y = Math.round(114 + 62 * Math.sin(rad));
            const angle = Math.round((rad * 180) / Math.PI + 90);
            seats.push({ seatNumber: i + 1, x, y, angle });
        }
        return seats;
    }

    // Rectangular / Square / L-Shaped / U-Shaped / Custom:
    // Tighter spacing along edges, using (i + 1) / (sideCount + 1) so chairs sit naturally centered,
    // and place on left/right sides too when n >= 6 or Square with 4 seats!
    const tableW = shape === 'Square' ? 84 : 132;
    const tableH = shape === 'Square' ? 84 : 68;
    const offsetY = tableH / 2 + 13;
    const offsetX = tableW / 2 + 13;

    let topCount = Math.ceil(n / 2);
    let bottomCount = Math.floor(n / 2);
    let leftCount = 0;
    let rightCount = 0;

    if (n >= 6) {
        leftCount = 1;
        rightCount = 1;
        const rem = n - 2;
        topCount = Math.ceil(rem / 2);
        bottomCount = Math.floor(rem / 2);
    }

    let seatIdx = 1;
    for (let i = 0; i < topCount; i++) {
        const x = Math.round(140 - tableW / 2 + ((i + 1) * tableW) / (topCount + 1));
        seats.push({ seatNumber: seatIdx++, x, y: Math.round(90 - offsetY), angle: 0 });
    }
    for (let i = 0; i < rightCount; i++) {
        const y = Math.round(90 - tableH / 2 + ((i + 1) * tableH) / (rightCount + 1));
        seats.push({ seatNumber: seatIdx++, x: Math.round(140 + offsetX), y, angle: 90 });
    }
    for (let i = 0; i < bottomCount; i++) {
        const x = Math.round(140 - tableW / 2 + ((i + 1) * tableW) / (bottomCount + 1));
        seats.push({ seatNumber: seatIdx++, x, y: Math.round(90 + offsetY), angle: 180 });
    }
    for (let i = 0; i < leftCount; i++) {
        const y = Math.round(90 - tableH / 2 + ((i + 1) * tableH) / (leftCount + 1));
        seats.push({ seatNumber: seatIdx++, x: Math.round(140 - offsetX), y, angle: 270 });
    }
    return seats;
};

export const renderTableShape = (shape, isExtrusionLayer = false) => {
    const commonProps = isExtrusionLayer
        ? {
            fill: '#4338ca',
            stroke: '#312e81',
            strokeWidth: '1.5',
        }
        : {
            fill: '#ffffff',
            stroke: '#4f46e5',
            strokeWidth: '2.5',
        };

    switch (shape) {
        case 'Round':
            return <circle cx="140" cy="90" r="40" {...commonProps} />;
        case 'Square':
            return <rect x="98" y="48" width="84" height="84" rx="14" {...commonProps} />;
        case 'Oval':
            return <ellipse cx="140" cy="90" rx="64" ry="34" {...commonProps} />;
        case 'Semicircular':
            return <path d="M 74 116 A 66 56 0 0 1 206 116 Z" {...commonProps} />;
        case 'Hexagonal':
            return <polygon points="104,48 176,48 206,90 176,132 104,132 74,90" {...commonProps} />;
        case 'L-Shaped':
            return <path d="M 76 46 H 128 V 92 H 204 V 134 H 76 Z" strokeLinejoin="round" {...commonProps} />;
        case 'U-Shaped':
            return <path d="M 74 48 H 112 V 104 H 168 V 48 H 206 V 134 H 74 Z" strokeLinejoin="round" {...commonProps} />;
        case 'Custom':
            return (
                <rect
                    x="78"
                    y="54"
                    width="124"
                    height="72"
                    rx="22"
                    {...commonProps}
                    strokeDasharray={isExtrusionLayer ? undefined : '6 3'}
                />
            );
        case 'Rectangle':
        default:
            return <rect x="74" y="56" width="132" height="68" rx="12" {...commonProps} />;
    }
};

const TableVisualPreview = ({
    tableNumber,
    shape = 'Rectangle',
    seatingType = 'Chair',
    capacity = 4,
    diningExperience = 'Standard',
    environment = 'Indoor',
    climateControl = 'Non-AC',
    privacy = 'Open',
    position = 'Centre',
    bookingType = 'Entire Table',
    allowSplit = true,
    allowMerge = true,
    seatPositions: customSeatPositions,
    onSeatPositionsChange,
}) => {
    const { theme } = useTheme();
    const svgRef = useRef(null);
    const [viewMode, setViewMode] = useState('2D');
    const [tiltX, setTiltX] = useState(48);
    const [rotZ, setRotZ] = useState(-18);
    const [dragging3d, setDragging3d] = useState(false);
    const [dragStart3d, setDragStart3d] = useState({ x: 0, y: 0, tiltX: 48, rotZ: -18 });
    const [draggingSeatIdx, setDraggingSeatIdx] = useState(null);

    const numericCapacity = Math.max(1, parseInt(capacity, 10) || 1);
    const isLongSeat = LONG_SEAT_TYPES.has(seatingType) && shape !== 'Round' && shape !== 'Oval' && shape !== 'Semicircular';
    const defaultSeats = isLongSeat ? [] : getDefaultSeatPositions(shape, seatingType, numericCapacity);
    const activeSeats = isLongSeat
        ? []
        : defaultSeats.map((def, idx) => {
            const saved = Array.isArray(customSeatPositions) ? customSeatPositions[idx] : null;
            return saved && typeof saved.x === 'number' && typeof saved.y === 'number'
                ? { ...def, x: saved.x, y: saved.y, angle: saved.angle ?? def.angle }
                : def;
        });

    const hasCustomSeats = Array.isArray(customSeatPositions) && customSeatPositions.length > 0;
    const extraSeats = numericCapacity > 16 ? numericCapacity - 16 : 0;

    const toSvgCoords = (clientX, clientY) => {
        const el = svgRef.current;
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        const x = Math.max(18, Math.min(262, ((clientX - rect.left) / rect.width) * 280));
        const y = Math.max(18, Math.min(162, ((clientY - rect.top) / rect.height) * 180));
        return { x: Math.round(x), y: Math.round(y) };
    };

    const handleSeatDragStart = (e, idx) => {
        if (viewMode !== '2D') return;
        e.stopPropagation();
        setDraggingSeatIdx(idx);
    };

    const handlePointerDown = (e) => {
        if (viewMode !== '3D') return;
        setDragging3d(true);
        setDragStart3d({ x: e.clientX, y: e.clientY, tiltX, rotZ });
    };

    const handlePointerMove = (e) => {
        if (draggingSeatIdx !== null && viewMode === '2D') {
            const pt = toSvgCoords(e.clientX, e.clientY);
            if (!pt) return;
            // Orient chair backrest away from table center (140, 90) so seat faces the table on all 4 sides
            const rad = Math.atan2(pt.y - 90, pt.x - 140);
            const angle = Math.round((rad * 180) / Math.PI + 90);
            const next = activeSeats.map((s, idx) =>
                idx === draggingSeatIdx ? { ...s, x: pt.x, y: pt.y, angle } : s
            );
            if (onSeatPositionsChange) onSeatPositionsChange(next);
            return;
        }
        if (dragging3d && viewMode === '3D') {
            const dx = e.clientX - dragStart3d.x;
            const dy = e.clientY - dragStart3d.y;
            setRotZ(Math.max(-60, Math.min(60, dragStart3d.rotZ + dx * 0.45)));
            setTiltX(Math.max(20, Math.min(68, dragStart3d.tiltX - dy * 0.35)));
        }
    };

    const handlePointerUp = () => {
        setDragging3d(false);
        setDraggingSeatIdx(null);
    };

    const renderSeats = (allowDrag) =>
        isLongSeat
            ? renderLongSeatGroup(seatingType, shape, numericCapacity)
            : activeSeats.map((pos, idx) =>
                renderSeatElement(
                    seatingType,
                    pos.x,
                    pos.y,
                    pos.angle,
                    idx,
                    seatingType === 'Mixed',
                    allowDrag ? { onStart: handleSeatDragStart } : null
                )
            );

    const renderPreviewSvg = (layerMode = 'flat') => (
        <svg
            ref={layerMode === 'flat' ? svgRef : undefined}
            viewBox="0 0 280 180"
            className="w-full h-full select-none"
        >
            <defs>
                <pattern id="table-preview-grid" width="16" height="16" patternUnits="userSpaceOnUse">
                    <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#e2e8f0" strokeWidth="0.7" />
                </pattern>
            </defs>

            {layerMode === 'flat' && (
                <>
                    <rect width="280" height="180" fill="url(#table-preview-grid)" />
                    {renderTableShape(shape, false)}
                    {renderSeats(true)}
                </>
            )}

            {layerMode === '3d-floor' && (
                <>
                    <rect x="20" y="14" width="240" height="152" rx="18" fill="url(#table-preview-grid)" stroke="#cbd5e1" strokeWidth="1.2" />
                    <g opacity="0.2" transform="translate(8, 12)">
                        {renderTableShape(shape, true)}
                    </g>
                    <circle cx="140" cy="90" r="10" fill="#4f46e5" opacity="0.4" />
                </>
            )}

            {layerMode === '3d-seats' && renderSeats(false)}
            {layerMode === '3d-table-depth' && renderTableShape(shape, true)}
            {layerMode === '3d-table-top' && renderTableShape(shape, false)}

            {(layerMode === 'flat' || layerMode === '3d-table-top') && (
                <>
                    <text
                        x="140"
                        y={shape === 'Semicircular' ? '96' : '87'}
                        textAnchor="middle"
                        fontSize="12"
                        fontWeight="900"
                        fill="#0f172a"
                        className="pointer-events-none"
                    >
                        {tableNumber || 'Table 01'}
                    </text>
                    <text
                        x="140"
                        y={shape === 'Semicircular' ? '110' : '102'}
                        textAnchor="middle"
                        fontSize="9.5"
                        fontWeight="700"
                        fill="#4f46e5"
                        className="pointer-events-none"
                    >
                        {numericCapacity} {numericCapacity === 1 ? 'seat' : 'seats'}
                        {extraSeats > 0 ? ` (+${extraSeats})` : ''}
                    </text>
                </>
            )}
        </svg>
    );

    return (
        <div className={`p-4 rounded-2xl border ${theme.borderLight} ${theme.pageBg} space-y-3 h-full flex flex-col justify-between`}>
            <div className="flex items-center justify-between gap-2">
                <p className={`text-[10px] font-black uppercase tracking-widest ${theme.textMuted}`}>
                    Table &amp; Seating Preview
                </p>

                <div className="flex items-center gap-1.5">
                    {viewMode === '2D' && hasCustomSeats && onSeatPositionsChange && (
                        <button
                            type="button"
                            onClick={() => onSeatPositionsChange([])}
                            title="Reset seat positions"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-600 hover:text-indigo-600 cursor-pointer"
                        >
                            <RotateCcw size={10} />
                            <span>Reset</span>
                        </button>
                    )}

                    <div className="inline-flex items-center rounded-lg bg-white border border-slate-200 p-0.5">
                        <button
                            type="button"
                            onClick={() => setViewMode('2D')}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black cursor-pointer transition-colors ${
                                viewMode === '2D' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-indigo-600'
                            }`}
                        >
                            <Layers size={11} />
                            <span>2D</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('3D')}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black cursor-pointer transition-colors ${
                                viewMode === '3D' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-indigo-600'
                            }`}
                        >
                            <Box size={11} />
                            <span>3D</span>
                        </button>
                    </div>

                    {viewMode === '3D' && (
                        <button
                            type="button"
                            onClick={() => {
                                setTiltX(48);
                                setRotZ(-18);
                            }}
                            title="Reset 3D angle"
                            className="p-1 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-indigo-600 cursor-pointer"
                        >
                            <RotateCcw size={11} />
                        </button>
                    )}
                </div>
            </div>

            <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className={`w-full h-48 sm:h-52 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden relative touch-none ${
                    viewMode === '3D' ? 'cursor-grab active:cursor-grabbing bg-gradient-to-b from-slate-50 to-indigo-50/40' : ''
                }`}
                style={viewMode === '3D' ? { perspective: '760px' } : undefined}
            >
                {viewMode === '2D' ? (
                    <>
                        {renderPreviewSvg('flat')}
                        {!isLongSeat && (
                            <span className="absolute bottom-1.5 right-2 text-[9px] font-bold text-slate-400 pointer-events-none">
                                Drag seats to adjust
                            </span>
                        )}
                    </>
                ) : (
                    <>
                        <div
                            className="relative w-full h-full transition-transform duration-75"
                            style={{
                                transformStyle: 'preserve-3d',
                                transform: `rotateX(${tiltX}deg) rotateZ(${rotZ}deg) scale(0.88)`,
                            }}
                        >
                            <div className="absolute inset-0" style={{ transform: 'translateZ(-12px)' }}>
                                {renderPreviewSvg('3d-floor')}
                            </div>
                            <div className="absolute inset-0" style={{ transform: 'translateZ(2px)' }}>
                                {renderPreviewSvg('3d-seats')}
                            </div>
                            <div className="absolute inset-0" style={{ transform: 'translateZ(6px)' }}>
                                {renderPreviewSvg('3d-table-depth')}
                            </div>
                            <div className="absolute inset-0" style={{ transform: 'translateZ(14px)' }}>
                                {renderPreviewSvg('3d-table-top')}
                            </div>
                        </div>
                        <span className="absolute bottom-1.5 right-2 text-[9px] font-bold text-slate-400 pointer-events-none">
                            Drag to rotate 3D
                        </span>
                    </>
                )}
            </div>

            <div className="text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                    <p className={`font-black text-sm ${theme.textPrimary} truncate`}>
                        {tableNumber || 'Table 01'} · {diningExperience}
                    </p>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 shrink-0">
                        {shape} · {seatingType}
                    </span>
                </div>
                <p className={theme.textSecondary}>
                    {numericCapacity} seats · {seatingType} · {shape}
                </p>
                <p className={theme.textSecondary}>
                    {environment} · {climateControl} · {privacy} · {position}
                </p>
                <p className={theme.textSecondary}>
                    Booking: <strong>{bookingType}</strong>
                </p>
                <p className={theme.textSecondary}>
                    Splitting: <strong>{allowSplit ? 'Yes' : 'No'}</strong> · Merging: <strong>{allowMerge ? 'Yes' : 'No'}</strong>
                </p>
            </div>
        </div>
    );
};

export default TableVisualPreview;
