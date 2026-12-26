'use client'

import React from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  BarChart,
  Bar,
  LineChart,
  Line,
  Legend,
} from 'recharts'

function DarkTooltip({ active, payload, label, formatter }: any) {
  if (!active || !payload || !payload.length) return null
  return (
    <div className="bg-[#0f1418]/95 backdrop-blur-xl border border-white/[0.12] rounded-2xl px-3.5 py-2.5 shadow-[0_20px_50px_-16px_rgba(0,0,0,0.9)] text-xs">
      <p className="text-nx-muted font-medium mb-1.5">{label}</p>
      {payload.map((entry: any, idx: number) => (
        <div key={idx} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-white/80">
            <span className="w-2 h-2 rounded-full" style={{ background: entry.color || entry.stroke, boxShadow: `0 0 8px ${entry.color || entry.stroke}` }} />
            {entry.name}
          </span>
          <span className="font-mono-num text-white font-semibold">
            {formatter ? formatter(entry.value, entry.name) : Math.round(Number(entry.value) * 10) / 10}
          </span>
        </div>
      ))}
    </div>
  )
}

const gridStroke = 'rgba(255,255,255,0.055)'
const axisProps = { stroke: '#5c666f', fontSize: 11, tickLine: false, axisLine: false, tickMargin: 8 }

export function CaloriesWeekChart({ data, goal }: { data: any[]; goal?: number }) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="nxBar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e6ff7a" stopOpacity={1} />
              <stop offset="100%" stopColor="#b8e02e" stopOpacity={0.7} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={gridStroke} vertical={false} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis {...axisProps} />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,0.035)', radius: 8 }} content={<DarkTooltip formatter={(v: any) => `${Math.round(v)} kcal`} />} />
          {goal ? <ReferenceLine y={goal} stroke="#d6ff3f" strokeOpacity={0.7} strokeDasharray="4 4" label={{ value: 'Meta', fill: '#d6ff3f', fontSize: 11, position: 'insideTopRight' }} /> : null}
          <Bar dataKey="calories" name="Calorias" fill="url(#nxBar)" radius={[8, 8, 4, 4]} maxBarSize={40} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function MacrosEvolutionChart({ data }: { data: any[] }) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="gProt" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#d6ff3f" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#d6ff3f" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="gCarb" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5ea9ff" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#5ea9ff" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={gridStroke} vertical={false} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis {...axisProps} />
          <Tooltip content={<DarkTooltip formatter={(v: any) => `${Math.round(v)} g`} />} />
          <Legend wrapperStyle={{ fontSize: 12, color: '#9aa3aa', paddingTop: 6 }} iconType="circle" iconSize={8} />
          <Area type="monotone" dataKey="protein" name="Proteína (g)" stroke="#d6ff3f" strokeWidth={2.2} fill="url(#gProt)" />
          <Area type="monotone" dataKey="carbs" name="Carboidratos (g)" stroke="#5ea9ff" strokeWidth={2.2} fill="url(#gCarb)" />
          <Area type="monotone" dataKey="fat" name="Gordura (g)" stroke="#f5b942" strokeWidth={2.2} fill="none" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

export function WeightEvolutionChart({ data, target }: { data: any[]; target?: number | null }) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 15, left: -15, bottom: 0 }}>
          <CartesianGrid stroke={gridStroke} vertical={false} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis domain={['dataMin - 2', 'dataMax + 2']} {...axisProps} />
          <Tooltip content={<DarkTooltip formatter={(v: any) => `${Number(v).toFixed(2)} kg`} />} />
          {target != null && <ReferenceLine y={target} stroke="#d6ff3f" strokeOpacity={0.8} strokeDasharray="4 4" label={{ value: 'Meta', fill: '#d6ff3f', fontSize: 11 }} />}
          <Line
            type="monotone"
            dataKey="weight"
            name="Peso (kg)"
            stroke="#ffffff"
            strokeWidth={2.5}
            dot={{ r: 4, fill: '#0b0e10', stroke: '#d6ff3f', strokeWidth: 2 }}
            activeDot={{ r: 6, fill: '#d6ff3f', stroke: '#0b0e10' }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function CircumferenceChart({ data }: { data: any[] }) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 15, left: -15, bottom: 0 }}>
          <CartesianGrid stroke={gridStroke} vertical={false} />
          <XAxis dataKey="date" {...axisProps} />
          <YAxis domain={['dataMin - 5', 'dataMax + 5']} {...axisProps} />
          <Tooltip content={<DarkTooltip formatter={(v: any) => `${v} cm`} />} />
          <Legend wrapperStyle={{ fontSize: 12, color: '#9aa3aa' }} iconType="circle" iconSize={8} />
          <Line type="monotone" dataKey="waist" name="Cintura" stroke="#d6ff3f" strokeWidth={2.2} dot={false} connectNulls />
          <Line type="monotone" dataKey="chest" name="Peitoral" stroke="#5ea9ff" strokeWidth={2.2} dot={false} connectNulls />
          <Line type="monotone" dataKey="arm" name="Braço" stroke="#f5b942" strokeWidth={2.2} dot={false} connectNulls />
          <Line type="monotone" dataKey="thigh" name="Coxa" stroke="#a78bfa" strokeWidth={2.2} dot={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
