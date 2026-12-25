import React, { useState } from 'react';
import { Phone, Plus, Radio, Trash2 } from 'lucide-react';
import {
  EmergencyBroadcast,
  EmergencyIncident,
  EmergencyServiceContact,
  FamilyContact,
  SeverityRating,
} from '../types';
import { formatCoords } from '../lib/geo';

interface EmergencyViewProps {
  familyContacts: FamilyContact[];
  emergencyServices: EmergencyServiceContact[];
  incidents: EmergencyIncident[];
  ratings: SeverityRating[];
  broadcasts: EmergencyBroadcast[];
  onSaveFamilyContacts: (contacts: FamilyContact[]) => void;
}

export const EmergencyView: React.FC<EmergencyViewProps> = ({
  familyContacts,
  emergencyServices,
  incidents,
  ratings,
  broadcasts,
  onSaveFamilyContacts,
}) => {
  const [name, setName] = useState('');
  const [relation, setRelation] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    if (familyContacts.length >= 8) return;
    const next: FamilyContact = {
      id: `fam-${Date.now()}`,
      name: name.trim(),
      relation: relation.trim() || 'Family',
      phone: phone.trim(),
      email: email.trim() || undefined,
    };
    onSaveFamilyContacts([...familyContacts, next]);
    setName('');
    setRelation('');
    setPhone('');
    setEmail('');
  };

  const handleRemove = (id: string) => {
    onSaveFamilyContacts(familyContacts.filter((c) => c.id !== id));
  };

  return (
    <div className="p-4 lg:p-6 pb-20 md:pb-8 max-w-[1400px] mx-auto w-full space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-100">
          Emergency Contacts & Dispatch Log
        </h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Manage your personal family contacts, inspect admin emergency service lines, and track incident escalations & Level 3 broadcasts.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* User Family Emergency Contacts */}
        <section className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Your Emergency Family Contacts
            </h2>
            <span className="text-xs font-mono text-slate-400">{familyContacts.length} / 8</span>
          </div>

          <div className="space-y-2">
            {familyContacts.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">
                No family contacts added yet. They will be dialed if you press Help Needed during a sudden-stop alert.
              </p>
            ) : (
              familyContacts.map((fc) => (
                <div
                  key={fc.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#070B12] border border-[#1E293B]"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {fc.name} <span className="text-slate-400 font-normal">· {fc.relation}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      {fc.phone}
                      {fc.email ? ` · ${fc.email}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={`tel:${fc.phone}`}
                      className="p-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white"
                      title={`Call ${fc.name}`}
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleRemove(fc.id)}
                      className="p-1.5 rounded text-slate-400 hover:text-rose-400 cursor-pointer"
                      title="Remove contact"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleAdd} className="border-t border-[#1E293B] pt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contact name"
              className="px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              required
            />
            <input
              type="text"
              value={relation}
              onChange={(e) => setRelation(e.target.value)}
              placeholder="Relationship (e.g., Mother)"
              className="px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number"
              className="px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              required
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email (optional)"
              className="px-3 py-2 text-xs bg-[#070B12] border border-[#1E293B] rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={familyContacts.length >= 8}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-[#070B12] rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Family Contact
            </button>
          </form>
        </section>

        {/* Admin Emergency Services Directory */}
        <section className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Emergency Services Directory
            </h2>
            <span className="text-[11px] text-slate-400">Configured by Admin</span>
          </div>

          {emergencyServices.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">No emergency services added by admin yet.</p>
          ) : (
            <div className="space-y-2">
              {emergencyServices.map((svc) => (
                <div
                  key={svc.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#070B12] border border-[#1E293B]"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {svc.name}{' '}
                      <span className="text-emerald-400 font-normal">
                        · {svc.type.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                      {svc.phone} · Radius {svc.coverageRadiusKm} km
                    </div>
                    {svc.notes && <div className="text-[11px] text-slate-500 mt-0.5">{svc.notes}</div>}
                  </div>
                  <a
                    href={`tel:${svc.phone}`}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded-lg"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Call
                  </a>
                </div>
              ))}
            </div>
          )}

          <p className="text-[11px] text-slate-500 border-t border-[#1E293B] pt-3 leading-relaxed">
            Safety Notice: Road Buddy is a road-safety awareness aid and does not replace calling official emergency services (e.g., 112 / 911) directly. Map overlays are for visual orientation only.
          </p>
        </section>
      </div>

      {/* Level 3 & Help Broadcasts */}
      <section className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-100 flex items-center gap-2">
            <Radio className="w-4 h-4 text-rose-400" />
            Emergency Dispatch Broadcasts
          </h2>
          <span className="text-xs font-mono text-slate-400">{broadcasts.length} sent</span>
        </div>

        {broadcasts.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center border-t border-[#1E293B]">
            No emergency broadcasts yet. Pressing Help Needed or submitting a Level 3 severity rating triggers an immediate broadcast here.
          </p>
        ) : (
          <div className="divide-y divide-[#1E293B]/60">
            {broadcasts.map((b) => (
              <div key={b.id} className="py-3 flex flex-wrap items-start justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-rose-300">
                    {b.trigger === 'level_3_severity'
                      ? '✖ Level 3 Severe Accident Broadcast'
                      : '✖ Help Needed Outreach'}{' '}
                    · {b.deviceLabel}
                  </div>
                  <p className="text-slate-300 mt-0.5">{b.message}</p>
                  <div className="text-[11px] font-mono text-slate-400 mt-1">
                    {formatCoords(b.lat, b.lng)} · Services:{' '}
                    {b.recipientServices.map((s) => s.name).join(', ') || 'None'}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {new Date(b.timestampMs).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Incident History & Severity Ratings */}
      <section className="bg-[#0F1725] border border-[#1E293B] rounded-xl p-4 space-y-3">
        <h2 className="font-display text-base font-semibold text-slate-100">
          Recent Sudden-Stop Incidents & Ratings
        </h2>
        {incidents.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center border-t border-[#1E293B]">
            No sudden-stop incidents triggered yet.
          </p>
        ) : (
          <div className="divide-y divide-[#1E293B]/60 text-xs">
            {incidents.map((inc) => {
              const incRatings = ratings.filter((r) => r.incidentId === inc.id);
              return (
                <div key={inc.id} className="py-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-100">
                      {inc.deviceLabel} · {Math.round(inc.speedBeforeKmh)} → 0 km/h ({inc.dropDurationSec.toFixed(1)}s)
                    </span>
                    <span
                      className={`font-mono ${
                        inc.status === 'resolved_ok'
                          ? 'text-emerald-400'
                          : inc.status === 'level3_dispatched' || inc.status === 'help_requested'
                          ? 'text-rose-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {inc.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {formatCoords(inc.lat, inc.lng)} · Approaching warned: {inc.approachingDeviceIds.length} · Closest responders: {inc.closestDeviceIds.length}
                  </div>
                  {incRatings.length > 0 && (
                    <div className="pt-1 space-y-1">
                      {incRatings.map((r) => (
                        <div key={r.id} className="text-[11px] text-slate-300 font-mono">
                          Level {r.level} by {r.raterLabel} ({Math.round(r.distanceM)} m){r.note ? ` — "${r.note}"` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
