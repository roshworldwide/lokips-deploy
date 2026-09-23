import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, Check, Lock, Shield, ShieldCheck, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";
import { getBookings, isAuthed, saveBookings, type Booking } from "@/pages/manage/Index";
import { sendFormSubmitNotification } from "@/lib/formsubmit";

const INDUSTRIES = [
  "Technology & Software", "Artificial Intelligence & Machine Learning", "Cybersecurity",
  "Telecommunications", "Financial Services", "Banking", "Insurance", "FinTech",
  "Healthcare & Hospitals", "Pharmaceuticals", "Biotechnology", "Medical Devices",
  "Education & EdTech", "Retail & E-commerce", "Consumer Goods", "Manufacturing",
  "Automotive", "Aerospace & Defense", "Energy & Utilities", "Oil & Gas",
  "Renewable Energy", "Construction & Engineering", "Real Estate & Property",
  "Transportation & Logistics", "Travel & Hospitality", "Food & Beverage",
  "Agriculture & AgriTech", "Media & Entertainment", "Advertising & Marketing",
  "Professional Services", "Legal Services", "Government & Public Sector",
  "Nonprofit & Social Impact", "Research & Development", "Other",
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

type EnterpriseForm = {
  companyName: string;
  industry: string;
  country: CountryCode;
  phoneCountry: CountryCode;
  phone: string;
  companyEmail: string;
  description: string;
  representativeName: string;
  representativeEmail: string;
};

type FieldErrors = Partial<Record<keyof EnterpriseForm, string>>;

const initialForm: EnterpriseForm = {
  companyName: "",
  industry: "",
  country: "IN",
  phoneCountry: "IN",
  phone: "",
  companyEmail: "",
  description: "",
  representativeName: "",
  representativeEmail: "",
};

const inputClass = "w-full min-h-11 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 text-sm text-white outline-none transition placeholder:text-gray-600 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20";
const errorInputClass = "border-red-500/70 bg-red-500/[0.06] focus:border-red-500 focus:ring-red-500/20";

function TrustTags() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2" aria-label="Request security">
      {[
        { label: "Confidential", icon: Lock },
        { label: "Secure", icon: ShieldCheck },
        { label: "Safe", icon: Shield },
      ].map(({ label, icon: Icon }) => (
        <span key={label} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 text-xs font-semibold text-sky-200">
          <Icon className="h-3.5 w-3.5" /> {label}
        </span>
      ))}
    </div>
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1.5 text-xs font-medium text-red-400">{message}</p> : null;
}

type LokipsUser = { name: string; email: string; phone: string };

function readLokipsUser(): LokipsUser | null {
  try {
    const stored = localStorage.getItem("dh_user");
    return stored ? JSON.parse(stored) as LokipsUser : null;
  } catch {
    return null;
  }
}

function normalizedPhone(value?: string) {
  return (value || "").replace(/\D/g, "");
}

function findEnterpriseBooking(status: Booking["status"], profile: LokipsUser | null) {
  return getBookings().find((booking) => {
    if (booking.kind !== "enterprise" || booking.status !== status) return false;
    if (!profile) return false;
    const sameEmail = booking.email.toLowerCase() === profile.email.toLowerCase();
    const profilePhone = normalizedPhone(profile.phone);
    const samePhone = profilePhone.length >= 10 && normalizedPhone(booking.phone).endsWith(profilePhone.slice(-10));
    return sameEmail || samePhone;
  }) || null;
}

function generateBookingId() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let suffix = "";
  for (let index = 0; index < 6; index += 1) suffix += chars[Math.floor(Math.random() * chars.length)];
  return `DH-${new Date().getFullYear()}-${suffix}`;
}

function formatRequestedIst(value?: string) {
  if (!value) return "Request time unavailable";
  return `Requested on ${new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })} IST`;
}

export default function EnterprisePage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<EnterpriseForm>(initialForm);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [profile, setProfile] = useState<LokipsUser | null>(null);
  const [statusBooking, setStatusBooking] = useState<Booking | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const countries = useMemo(() => {
    const displayNames = new Intl.DisplayNames(["en"], { type: "region" });
    return getCountries()
      .map((iso) => ({
        iso,
        name: displayNames.of(iso) || iso,
        callingCode: `+${getCountryCallingCode(iso)}`,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, []);

  useEffect(() => {
    if (!isAuthed()) {
      navigate("/manage?redirect=enterprise", { replace: true });
      return;
    }

    const user = readLokipsUser();
    setProfile(user);
    setStatusBooking(findEnterpriseBooking("requested", user) || findEnterpriseBooking("ongoing", user));
    setAuthChecked(true);
  }, [navigate]);

  const update = <K extends keyof EnterpriseForm>(key: K, value: EnterpriseForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const validate = () => {
    const next: FieldErrors = {};
    if (!form.companyName.trim()) next.companyName = "Company name is required.";
    if (!form.industry) next.industry = "Please select an industry.";
    if (!form.country) next.country = "Please select a country.";
    if (!form.phone.trim()) {
      next.phone = "Contact phone is required.";
    } else {
      const callingCode = getCountryCallingCode(form.phoneCountry);
      const phone = parsePhoneNumberFromString(`+${callingCode}${form.phone.replace(/\D/g, "")}`, form.phoneCountry);
      if (!phone?.isValid()) next.phone = "Enter a valid phone number for the selected country code.";
    }
    if (!form.companyEmail.trim()) next.companyEmail = "Company email is required.";
    else if (!EMAIL_PATTERN.test(form.companyEmail)) next.companyEmail = "Enter a valid company email address.";
    if (!form.description.trim()) next.description = "Please briefly describe the issue or project.";
    else if (form.description.trim().length < 20) next.description = "Please provide at least 20 characters.";
    if (!form.representativeName.trim()) next.representativeName = "Representative name is required.";
    if (!form.representativeEmail.trim()) next.representativeEmail = "Representative email is required.";
    else if (!EMAIL_PATTERN.test(form.representativeEmail)) next.representativeEmail = "Enter a valid representative email address.";
    return next;
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();

    const existingRequested = findEnterpriseBooking("requested", profile || readLokipsUser());
    if (existingRequested) {
      setStatusBooking(existingRequested);
      return;
    }

    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const now = new Date();
    const callingCode = getCountryCallingCode(form.phoneCountry);
    const contactPhone = `+${callingCode}${form.phone.replace(/\D/g, "")}`;
    const bookingId = generateBookingId();
    const countryName = countries.find((country) => country.iso === form.country)?.name || form.country;
    const account = profile || readLokipsUser();
    const booking: Booking = {
      id: bookingId.toLowerCase().replace(/[^a-z0-9]/g, "-"),
      bookingId,
      kind: "enterprise",
      status: "requested",
      name: account?.name || form.representativeName,
      email: account?.email || form.representativeEmail,
      phone: account?.phone || contactPhone,
      bookedDate: now.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
      requestedAt: now.toISOString(),
      price: "—",
      timeline: "—",
      excerptSource: form.description.slice(0, 120),
      companyName: form.companyName,
      companyIndustry: form.industry,
      companyCountry: countryName,
      contactPhone,
      companyEmail: form.companyEmail,
      projectDescription: form.description,
      representativeName: form.representativeName,
      representativeEmail: form.representativeEmail,
    };

    saveBookings([booking, ...getBookings()]);
    setStatusBooking(booking);

    void sendFormSubmitNotification(`New enterprise request — ${form.companyName}`, {
      bookingId,
      companyName: form.companyName,
      industry: form.industry,
      country: countryName,
      contactPhone,
      companyEmail: form.companyEmail,
      representativeName: form.representativeName,
      representativeEmail: form.representativeEmail,
      description: form.description,
    });
  };

  if (!authChecked) return <main className="min-h-screen bg-[#0a0a0a]" />;

  if (statusBooking?.status === "requested" || statusBooking?.status === "ongoing") {
    return (
      <main className="min-h-screen bg-[#0a0a0a] px-4 py-8 text-white sm:py-14">
        <motion.section
          initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}
          className="relative mx-auto flex min-h-[560px] w-full max-w-xl flex-col items-center justify-center overflow-hidden rounded-3xl border border-white/10 bg-[#131313] px-5 py-16 text-center shadow-2xl sm:px-10"
        >
          <button type="button" onClick={() => navigate("/")} aria-label="Close and return home"
            className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-gray-300 transition hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>

          <motion.div initial={{ scale: 0.25, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 210, damping: 14 }}
            className="mb-7 flex h-24 w-24 items-center justify-center rounded-full border border-sky-400/35 bg-sky-500/15 shadow-[0_0_45px_rgba(14,165,233,0.2)]">
            <motion.div initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.25, type: "spring" }}>
              <Check className="h-12 w-12 text-sky-400" strokeWidth={3} />
            </motion.div>
          </motion.div>

          <motion.h1 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="text-3xl font-bold tracking-tight sm:text-4xl">
            {statusBooking.status === "ongoing" ? "Meeting request accepted / Current" : "Meeting request submitted"}
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="mt-4 text-base font-medium text-white sm:text-lg">
            {statusBooking.status === "ongoing"
              ? "Lokips has accepted this enterprise meeting request. It is now current in Manage Bookings."
              : "Lokips team will contact you within 60 minutes."}
          </motion.p>
          <p className="mt-3 max-w-md text-sm leading-6 text-white">
            {statusBooking.status === "ongoing"
              ? "You can submit another enterprise request while this accepted request remains visible in Manage Bookings."
              : "Your enterprise request has been securely received. This status will remain here until Lokips accepts it."}
          </p>

          <div className="mt-5 rounded-full border border-sky-500/25 bg-sky-500/10 px-5 py-3 text-sm font-semibold text-sky-200">
            {formatRequestedIst(statusBooking.requestedAt)}
          </div>
          <div className="mt-7"><TrustTags /></div>
          <div className="mt-8 flex w-full max-w-sm flex-col gap-3 sm:flex-row">
            <button type="button" onClick={() => navigate("/manage")} className="flex min-h-11 flex-1 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] px-5 text-sm font-bold text-white transition hover:bg-white/10">
              Manage Bookings
            </button>
            {statusBooking.status === "ongoing" && (
              <button type="button" onClick={() => setStatusBooking(null)} className="flex min-h-11 flex-1 items-center justify-center rounded-full bg-sky-500 px-5 text-sm font-bold text-white transition hover:bg-sky-400">
                New Enterprise Request
              </button>
            )}
          </div>
        </motion.section>
      </main>
    );
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#0a0a0a] text-white">
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#0a0a0a]/95 px-4 py-3 backdrop-blur-xl">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <button type="button" onClick={() => navigate("/")} className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-gray-300 transition hover:bg-white/[0.06] hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Home
          </button>
          <span className="rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-sky-300">Enterprise</span>
        </div>
      </header>

      <div className="mx-auto w-full max-w-3xl px-4 py-9 sm:px-6 sm:py-14">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-400">Developer Help for Teams</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">Enterprise developer help request</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-gray-400 sm:text-base">
            Tell us about the technical issue your company is facing or the product you want to build. Our team will review your request and contact you within 60 minutes.
          </p>
        </motion.div>

        <motion.form onSubmit={submit} noValidate initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }}
          className="mt-8 rounded-3xl border border-white/10 bg-[#131313] p-5 shadow-2xl sm:p-8">
          <div className="mb-7 rounded-2xl border border-sky-500/20 bg-sky-500/[0.07] p-4"><TrustTags /></div>

          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-gray-200">
              Company Name <span className="text-red-400">*</span>
              <input value={form.companyName} onChange={(e) => update("companyName", e.target.value)} placeholder="Your company name" className={`${inputClass} mt-2 ${errors.companyName ? errorInputClass : ""}`} />
              <FieldError message={errors.companyName} />
            </label>

            <label className="block text-sm font-semibold text-gray-200">
              Industry <span className="text-red-400">*</span>
              <select value={form.industry} onChange={(e) => update("industry", e.target.value)} className={`${inputClass} mt-2 ${errors.industry ? errorInputClass : ""}`}>
                <option value="" className="bg-[#171717]">Select an industry</option>
                {INDUSTRIES.map((industry) => <option key={industry} value={industry} className="bg-[#171717]">{industry}</option>)}
              </select>
              <FieldError message={errors.industry} />
            </label>

            <label className="block text-sm font-semibold text-gray-200">
              Country <span className="text-red-400">*</span>
              <select value={form.country} onChange={(e) => update("country", e.target.value as CountryCode)} className={`${inputClass} mt-2 ${errors.country ? errorInputClass : ""}`}>
                {countries.map((country) => <option key={country.iso} value={country.iso} className="bg-[#171717]">{country.name}</option>)}
              </select>
              <FieldError message={errors.country} />
            </label>

            <div className="block text-sm font-semibold text-gray-200">
              Contact Phone <span className="text-red-400">*</span>
              <div className="mt-2 grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-2">
                <select aria-label="Phone country code" value={form.phoneCountry} onChange={(e) => { update("phoneCountry", e.target.value as CountryCode); setErrors((current) => ({ ...current, phone: undefined })); }} className={`${inputClass} min-w-0 ${errors.phone ? errorInputClass : ""}`}>
                  {countries.map((country) => <option key={country.iso} value={country.iso} className="bg-[#171717]">{country.name} ({country.callingCode})</option>)}
                </select>
                <input type="tel" inputMode="tel" value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="Phone number" className={`${inputClass} min-w-0 ${errors.phone ? errorInputClass : ""}`} />
              </div>
              <FieldError message={errors.phone} />
            </div>

            <label className="block text-sm font-semibold text-gray-200">
              Company Email <span className="text-red-400">*</span>
              <input type="email" value={form.companyEmail} onChange={(e) => update("companyEmail", e.target.value)} placeholder="company@example.com" className={`${inputClass} mt-2 ${errors.companyEmail ? errorInputClass : ""}`} />
              <FieldError message={errors.companyEmail} />
            </label>

            <label className="block text-sm font-semibold text-gray-200">
              Company Representative Name <span className="text-red-400">*</span>
              <input value={form.representativeName} onChange={(e) => update("representativeName", e.target.value)} placeholder="Representative's full name" className={`${inputClass} mt-2 ${errors.representativeName ? errorInputClass : ""}`} />
              <FieldError message={errors.representativeName} />
            </label>

            <label className="block text-sm font-semibold text-gray-200 sm:col-span-2">
              Representative Email Address <span className="text-red-400">*</span>
              <input type="email" value={form.representativeEmail} onChange={(e) => update("representativeEmail", e.target.value)} placeholder="representative@example.com" className={`${inputClass} mt-2 ${errors.representativeEmail ? errorInputClass : ""}`} />
              <FieldError message={errors.representativeEmail} />
            </label>

            <label className="block text-sm font-semibold text-gray-200 sm:col-span-2">
              Issue / Project Description <span className="text-red-400">*</span>
              <textarea rows={6} value={form.description} onChange={(e) => update("description", e.target.value)} placeholder="Briefly describe the issue your company is facing or the project you want to build, including the desired outcome and any important context." className={`${inputClass} mt-2 resize-y py-3 leading-6 ${errors.description ? errorInputClass : ""}`} />
              <FieldError message={errors.description} />
            </label>
          </div>

          <div className="mt-7 border-t border-white/[0.08] pt-6">
            <button type="submit" className="flex min-h-12 w-full items-center justify-center rounded-full bg-sky-500 px-6 text-sm font-bold text-white shadow-lg shadow-sky-500/15 transition hover:bg-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 focus:ring-offset-[#131313]">
              Submit Request
            </button>
            <p className="mt-3 text-center text-sm font-medium text-white">Lokips team will contact you within 60 minutes.</p>
          </div>
        </motion.form>
      </div>
    </main>
  );
}
