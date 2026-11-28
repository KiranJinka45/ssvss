"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Video,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  Check,
  Search,
  Sparkles,
} from "lucide-react";
import { generateLiveCallWhatsAppUrl, LiveCallSareeItem } from "@/lib/whatsapp";
import { formatINR } from "@/lib/pricing";
import { validateIndianMobile } from "@/lib/phoneValidation";
import { CATALOG, SareeSKU } from "@/data/catalog";
import { getAllMergedSarees } from "@/lib/collectionsStore";

interface LiveCallModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultSku?: string;
  defaultTitle?: string;
  defaultPrice?: number;
}

export function LiveCallModal({
  isOpen,
  onClose,
  defaultSku,
  defaultTitle,
  defaultPrice,
}: LiveCallModalProps) {
  const [allSarees, setAllSarees] = useState<SareeSKU[]>(CATALOG);
  const [selectedSkus, setSelectedSkus] = useState<string[]>(
    defaultSku ? [defaultSku.toUpperCase()] : []
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectionError, setSelectionError] = useState("");

  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [isRedirecting, setIsRedirecting] = useState(false);

  // Sync catalog & defaultSku whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setAllSarees(getAllMergedSarees());
    if (defaultSku) {
      setSelectedSkus([defaultSku.toUpperCase()]);
    } else {
      setSelectedSkus([]);
    }
    setSelectionError("");
    setSearchQuery("");
  }, [isOpen, defaultSku]);

  const selectedSarees = useMemo(() => {
    const selectedMap = new Map<string, LiveCallSareeItem>();
    for (const s of allSarees) {
      if (selectedSkus.includes(s.sku.toUpperCase())) {
        selectedMap.set(s.sku.toUpperCase(), {
          sku: s.sku,
          title: s.title,
          price: s.price,
        });
      }
    }
    // Fallback if defaultSku/defaultTitle was passed but not in catalog list
    if (defaultSku && defaultTitle && !selectedMap.has(defaultSku.toUpperCase())) {
      if (selectedSkus.includes(defaultSku.toUpperCase())) {
        selectedMap.set(defaultSku.toUpperCase(), {
          sku: defaultSku,
          title: defaultTitle,
          price: defaultPrice || 0,
        });
      }
    }
    return Array.from(selectedMap.values());
  }, [allSarees, selectedSkus, defaultSku, defaultTitle, defaultPrice]);

  const filteredSarees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allSarees;
    return allSarees.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.sku.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );
  }, [allSarees, searchQuery]);

  if (!isOpen) return null;

  const toggleSareeSelection = (sku: string) => {
    const upper = sku.toUpperCase();
    setSelectionError("");
    setSelectedSkus((prev) =>
      prev.includes(upper) ? prev.filter((item) => item !== upper) : [...prev, upper]
    );
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "");
    if (raw.length <= 10) {
      setPhone(raw);
      if (raw.length > 0) {
        if (!["6", "7", "8", "9"].includes(raw[0])) {
          setPhoneError(
            `Indian mobile numbers must start with 6, 7, 8, or 9 (starts with '${raw[0]}')`
          );
        } else if (raw.length === 10) {
          const res = validateIndianMobile(raw);
          setPhoneError(res.isValid ? "" : res.error || "Invalid mobile number");
        } else {
          setPhoneError("");
        }
      } else {
        setPhoneError("");
      }
    }
  };

  // Strict gate: customer can only request/start video call when at least 1 saree is selected
  const hasSelectedSarees = selectedSarees.length > 0;
  const isPhoneValid = phone.length === 10 && !phoneError;
  const canStartVideoCall =
    hasSelectedSarees && customerName.trim().length > 0 && isPhoneValid && !isRedirecting;

  const handleStartCall = (e: React.FormEvent) => {
    e.preventDefault();

    if (selectedSarees.length === 0) {
      setSelectionError(
        "Please select at least 1 saree you want to inspect before starting a WhatsApp video call."
      );
      return;
    }

    if (!customerName.trim()) {
      setSelectionError("Please enter your name.");
      return;
    }

    const validation = validateIndianMobile(phone);
    if (!validation.isValid) {
      setPhoneError(validation.error || "Please enter a valid 10-digit Indian mobile number");
      return;
    }

    const cleanPhone = validation.cleanPhone;
    setPhoneError("");
    setSelectionError("");
    setIsRedirecting(true);

    const primarySaree = selectedSarees[0];

    // 1. Non-blocking lead capture with selected saree(s)
    try {
      fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "INSTANT_VIDEO_CALL",
          leadType: "video_call",
          name: customerName.trim(),
          phone: `+91${cleanPhone}`,
          sku: primarySaree.sku,
          productTitle:
            selectedSarees.length === 1
              ? primarySaree.title
              : selectedSarees.map((s) => `${s.title} (${s.sku})`).join(", "),
          selectedSkus: selectedSarees.map((s) => s.sku),
          price: primarySaree.price || null,
          timestamp: new Date().toISOString(),
        }),
        keepalive: true,
      }).catch((err) => console.warn("Lead log warning:", err));
    } catch (err) {
      console.warn("Lead dispatch warning:", err);
    }

    // 2. Generate instant WhatsApp URL (only succeeds when sarees are selected)
    const whatsappUrl = generateLiveCallWhatsAppUrl({
      customerName: customerName.trim(),
      customerPhone: cleanPhone,
      selectedSarees: selectedSarees.map((s) => ({
        sku: s.sku,
        title: s.title,
        price: s.price,
      })),
    });

    // 3. Brief toast & redirect
    setTimeout(() => {
      window.open(whatsappUrl, "_blank");
      setIsRedirecting(false);
      onClose();
    }, 1100);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-loom-charcoal/70 backdrop-blur-sm animate-fadeIn">
      <div className="relative w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl sm:rounded-3xl bg-canvas border-2 border-gold/50 shadow-2xl p-4 sm:p-7">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full text-loom-stone hover:text-maroon hover:bg-canvas-surface transition-colors"
          aria-label="Close Modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="text-center mb-5">
          <div className="inline-flex p-2.5 rounded-full bg-silk-emeraldBg text-silk-emerald mb-2 border border-silk-emerald/30">
            <Video className="w-5 h-5 text-silk-emerald animate-pulse" />
          </div>
          <h3 className="font-serif text-2xl font-bold text-maroon">
            Live Loom Video Inspection
          </h3>
          <p className="text-xs text-loom-bronze mt-1 leading-relaxed">
            Select the saree(s) you wish to inspect, then connect with our Dharmavaram master weavers on WhatsApp Video Call.
          </p>
        </div>

        <form onSubmit={handleStartCall} className="space-y-4">
          {/* Mandatory Saree Selector */}
          <div className="rounded-2xl bg-canvas-surface border border-loom-border/90 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-maroon flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-gold" />
                <span>Select Saree(s) to Inspect *</span>
              </span>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  hasSelectedSarees
                    ? "bg-silk-emeraldBg text-silk-emerald"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {hasSelectedSarees
                  ? `${selectedSarees.length} Selected`
                  : "Required (Min 1)"}
              </span>
            </div>

            {/* Selected Sarees Chips */}
            {hasSelectedSarees && (
              <div className="flex flex-wrap gap-1.5">
                {selectedSarees.map((s) => (
                  <button
                    key={s.sku}
                    type="button"
                    onClick={() => toggleSareeSelection(s.sku)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-maroon text-canvas text-[11px] font-medium hover:bg-maroon-700 transition"
                    title="Click to remove"
                  >
                    <span className="truncate max-w-[180px]">{s.title}</span>
                    <X className="w-3 h-3 shrink-0" />
                  </button>
                ))}
              </div>
            )}

            {/* Search Filter */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-loom-stone absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search saree by name or SKU..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-loom-border text-xs text-loom-charcoal focus:border-maroon focus:outline-none"
              />
            </div>

            {/* Scrollable Saree Picker List */}
            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
              {filteredSarees.map((saree) => {
                const isSelected = selectedSkus.includes(saree.sku.toUpperCase());
                return (
                  <button
                    key={saree.sku}
                    type="button"
                    onClick={() => toggleSareeSelection(saree.sku)}
                    className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-all ${
                      isSelected
                        ? "bg-white border-maroon ring-1 ring-maroon shadow-xs"
                        : "bg-white/70 border-loom-border/70 hover:bg-white hover:border-gold"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={saree.images[0] || "/images/sarees/pure-01.jpg"}
                      alt={saree.title}
                      className="w-10 h-12 rounded-lg object-cover shrink-0 border border-loom-border/50"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-serif font-bold text-xs text-loom-charcoal truncate">
                        {saree.title}
                      </p>
                      <p className="text-[10px] text-loom-stone font-mono">
                        {saree.sku} • {formatINR(saree.price)}
                      </p>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                        isSelected
                          ? "bg-silk-emerald border-silk-emerald text-white"
                          : "border-loom-border bg-canvas"
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </div>
                  </button>
                );
              })}
              {filteredSarees.length === 0 && (
                <p className="text-xs text-loom-stone text-center py-3">
                  No sarees match &ldquo;{searchQuery}&rdquo;.
                </p>
              )}
            </div>

            {selectionError && (
              <p className="text-[11px] text-red-600 font-medium flex items-center gap-1 pt-0.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{selectionError}</span>
              </p>
            )}
          </div>

          {/* Customer Name */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-loom-charcoal mb-1">
              Your Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Ananya Reddy"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full px-4 py-2.5 rounded-xl bg-white border border-loom-border text-sm text-loom-charcoal focus:border-maroon focus:outline-none shadow-sm"
            />
          </div>

          {/* WhatsApp / Mobile Number */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold uppercase tracking-wider text-loom-charcoal">
                WhatsApp / Mobile Number *
              </label>
              {isPhoneValid && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-silk-emerald">
                  <Check className="w-3.5 h-3.5" /> Valid Mobile
                </span>
              )}
            </div>
            <div
              className={`relative flex rounded-xl border overflow-hidden bg-white shadow-sm transition-all ${
                phoneError
                  ? "border-red-500 ring-1 ring-red-500"
                  : phone.length === 10
                  ? "border-silk-emerald ring-1 ring-silk-emerald"
                  : "border-loom-border focus-within:border-maroon"
              }`}
            >
              <span className="px-3.5 py-2.5 bg-canvas-surface border-r border-loom-border text-xs font-bold text-loom-charcoal flex items-center gap-1 shrink-0">
                🇮🇳 +91
              </span>
              <input
                type="tel"
                required
                maxLength={10}
                placeholder="Enter 10-digit number (e.g. 9876543210)"
                value={phone}
                onChange={handlePhoneChange}
                className="w-full px-3.5 py-2.5 text-sm text-loom-charcoal font-mono tracking-wider focus:outline-none"
              />
            </div>
            {phoneError ? (
              <p className="text-[11px] text-red-600 mt-1.5 font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{phoneError}</span>
              </p>
            ) : (
              <p className="text-[10px] text-loom-stone mt-1">
                Indian mobile numbers must start with 6, 7, 8, or 9
              </p>
            )}
          </div>

          {/* Helper notice when no saree is selected yet */}
          {!hasSelectedSarees && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Please select at least <strong>1 saree</strong> above to enable WhatsApp Video Call with our store owner.
              </span>
            </div>
          )}

          {/* Primary Submit CTA — strictly gated on saree selection + valid name & phone */}
          <button
            type="submit"
            disabled={!canStartVideoCall}
            className={`w-full py-3.5 px-5 rounded-2xl bg-silk-emerald hover:bg-emerald-800 text-canvas font-bold text-sm tracking-wide shadow-lg transition-all flex items-center justify-center gap-2.5 group relative overflow-hidden ${
              !canStartVideoCall ? "opacity-55 cursor-not-allowed" : "cursor-pointer"
            }`}
          >
            <div className="relative flex items-center justify-center">
              <Video className="w-5 h-5 text-white" />
              {canStartVideoCall && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-300 animate-ping" />
              )}
            </div>
            <span>
              {isRedirecting
                ? "Connecting to Dharmavaram..."
                : !hasSelectedSarees
                ? "Select a Saree to Start Video Call"
                : "Start Live WhatsApp Video Call Now"}
            </span>
          </button>
        </form>

        {/* Dynamic Transition Banner when opening WhatsApp */}
        {isRedirecting && (
          <div className="mt-4 p-3 rounded-xl bg-gold-100 border border-gold/50 text-center animate-fadeIn">
            <p className="text-xs font-bold text-maroon flex items-center justify-center gap-1.5">
              <MessageCircle className="w-4 h-4 text-silk-emerald fill-silk-emerald" />
              Opening WhatsApp...
            </p>
            <p className="text-[11px] text-loom-charcoal mt-0.5">
              Tap the <strong>Video Call camera icon</strong> at top right to connect live with Dharmavaram!
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
