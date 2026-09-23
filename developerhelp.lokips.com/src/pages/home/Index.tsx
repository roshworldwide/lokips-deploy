import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { isAuthed } from "@/pages/manage/Index";
import {
  CheckCircle2,
  XCircle,
  ArrowRight,
  Shield,
  Clock,
  CreditCard,
  BookOpen,
  Lock,
  Settings,
  Building2,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Index() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white">
      {/* Main Content */}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        {/* Header Section */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="relative"
        >
          <div className="absolute top-0 right-0 flex items-center gap-2">
            <button
              onClick={() => navigate(isAuthed() ? "/enterprise" : "/manage?redirect=enterprise")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-sky-500/35 bg-sky-500/10 px-3 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/20"
            >
              <Building2 className="w-3.5 h-3.5" /> Enterprise
            </button>
            <button
              onClick={() => navigate("/manage")}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white bg-white px-3 text-xs font-semibold text-black transition-colors hover:bg-gray-200"
            >
              <Settings className="w-3.5 h-3.5" /> Manage
            </button>
          </div>
          <span className="inline-block px-3 py-1 rounded-md bg-white/10 text-gray-300 text-xs font-medium tracking-wide uppercase">
            Developer Help
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold mt-4 tracking-tight">
            Instant Developer Help
          </h1>
          <p className="text-gray-400 mt-2 text-base leading-relaxed">
            Building a project and stuck on a version issue, a stubborn bug, a
            syntax error, or something your AI agent just can't fix? Whether
            you're debugging an existing project or starting a brand-new idea
            from scratch, book a meet and a verified developer reaches out to
            you within 15 minutes. Built for developers, vibe coders, and teams
            who need real technical help now — not days later.
          </p>
          <div className="mt-6 flex items-baseline gap-3">
            <span className="text-sm text-gray-500">Booking is</span>
            <span className="text-3xl font-bold text-white">Free</span>
            <span className="text-gray-500 text-sm">pricing starts at ₹199</span>
          </div>
          <span className="inline-flex items-center gap-1.5 mt-3 px-3 py-1.5 rounded-md bg-white/5 border border-white/10 text-gray-300 text-xs font-medium">
            <Clock className="w-3.5 h-3.5" /> We reach out within 15 min
          </span>
        </motion.div>

        {/* THE PROBLEM */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.1 }}
          className="mt-12"
        >
          <h2 className="text-xs font-semibold tracking-[0.15em] text-gray-500 uppercase mb-4">
            The Problem
          </h2>
          <div className="bg-white/[0.04] border border-white/5 rounded-xl p-5 sm:p-6 space-y-3 text-sm text-gray-300 leading-relaxed">
            <p>
              While building a project, developers and vibe coders get stuck multiple times —
              version conflicts, bugs, syntax errors, or small issues that AI agents just can't
              fix. And it's not only debugging: many times you're starting a new idea and need
              an experienced developer beside you to help you get going and guide you through the build.
            </p>
            <p>
              So what do you do? You reach out to freelancers or development companies. But the
              waiting time is high, replies come late, the whole process is slow, and prices are inflated.
              You lose momentum right when you need to keep moving.
            </p>
            <p>
              You just need an experienced developer to jump in fast — understand your problem or
              your idea, and help you move forward. Instantly, safely, and without inflated pricing.
            </p>
          </div>
        </motion.div>

        {/* HOW LOKIPS SOLVES IT */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="mt-10"
        >
          <h2 className="text-xs font-semibold tracking-[0.15em] text-gray-500 uppercase mb-4">
            How Lokips Solves It
          </h2>
          <p className="text-sm text-gray-300 leading-relaxed">
            DeveloperHelp by Lokips connects you with a verified developer who reaches out within
            15 minutes of your booking. On the meet, they understand your exact situation — whether
            it's a version issue, a bug, a syntax error your AI agent couldn't crack, or a brand-new
            project idea you need help building from scratch. Booking is completely free; you only pay
            once, after the meet, when you and our representative together decide the price based on the
            actual scope of work — starting at ₹199. No inflated freelancer rates, no agency overhead,
            no long waiting. Your code stays private, and you're always in control.
          </p>
        </motion.div>

        {/* KEY STATS */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.3 }}
          className="mt-12 grid grid-cols-3 gap-3"
        >
          {[
            { value: "15", unit: "min", label: "We reach out within" },
            { value: "Free", unit: "booking", label: "Pay only after the meet" },
            { value: "₹199", unit: "onwards", label: "Fair, scope-based pricing" },
          ].map((stat, i) => (
            <div
              key={i}
              className="bg-white/[0.04] border border-white/5 rounded-xl p-4 text-center"
            >
              <div className="text-2xl sm:text-3xl font-bold text-white">
                {stat.value}
              </div>
              <div className="text-xs text-gray-500 mt-0.5">{stat.unit}</div>
              <div className="text-[11px] text-gray-400 mt-2">
                {stat.label}
              </div>
            </div>
          ))}
        </motion.div>

        {/* WHAT'S INCLUDED */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.4 }}
          className="mt-12"
        >
          <h2 className="text-xs font-semibold tracking-[0.15em] text-gray-500 uppercase mb-4">
            What's Included
          </h2>
          <div className="space-y-3">
            {[
              "A verified developer reaching out within 15 minutes of booking",
              "Help for existing projects — version issues, bugs, syntax errors, stuck points",
              "Help for new projects — guidance to plan and build your idea from scratch",
              "Fixes for the small issues your AI agent just can't solve",
              "1-on-1 meet to understand your problem or your idea in depth",
              "Free booking — you only pay once, after the meet",
              "Fair, scope-based pricing decided together — starting at ₹199",
              "No inflated freelancer rates, no agency overhead, no long waiting",
              "Full privacy and confidentiality guaranteed by signed agreements",
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-3">
                <CheckCircle2 className="w-4 h-4 text-green-500 mt-0.5 shrink-0" />
                <span className="text-sm text-gray-300">{item}</span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* WHY LOKIPS? — Comparison */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.5 }}
          className="mt-12"
        >
          <h2 className="text-xs font-semibold tracking-[0.15em] text-gray-500 uppercase mb-4">
            Why Lokips?
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {/* Others */}
            <div className="bg-red-500/[0.08] border border-red-500/20 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-red-400 mb-3">
                Others
              </h3>
              <ul className="space-y-2.5">
                {[
                  "Inflated pricing — high rates or lakhs in quotes",
                  "High waiting time, late replies",
                  "Slow, drawn-out process",
                  "Pay upfront before you know the scope",
                  "Code privacy varies — often unprotected",
                ].map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-gray-300">
                    <XCircle className="w-3.5 h-3.5 text-red-500 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            {/* Lokips */}
            <div className="bg-green-500/[0.08] border border-green-500/20 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-green-400 mb-3">
                Lokips
              </h3>
              <ul className="space-y-2.5">
                {[
                  "Fair, scope-based pricing starting at ₹199",
                  "We reach out within 15 minutes",
                  "Instant, fast help — no delays",
                  "Free booking, pay only after the meet",
                  "Strict code privacy — copy/screenshot forbidden",
                ].map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-gray-300">
                    <CheckCircle2 className="w-3.5 h-3.5 text-green-500 mt-0.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </motion.div>

        {/* HOW IT WORKS */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.6 }}
          className="mt-12"
        >
          <h2 className="text-xs font-semibold tracking-[0.15em] text-gray-500 uppercase mb-5">
            How It Works
          </h2>
          <div className="space-y-6">
            {[
              {
                step: 1,
                title: "Book a Meet",
                desc: "Click 'Book Meet' and choose your path — 'For Existing Project' if you're stuck on a bug or issue, or 'For New Project' if you're starting a fresh idea. Fill in the quick details. Booking is completely free.",
              },
              {
                step: 2,
                title: "We Reach Out in 15 Minutes",
                desc: "A verified developer reaches out to you within 15 minutes of your booking to understand your problem or your idea firsthand — no long waiting, no late replies.",
              },
              {
                step: 3,
                title: "Decide Pricing Together",
                desc: "After the meet, you and our representative decide the price together based on the actual scope of work — fair and scope-based, starting at ₹199. You only pay once, after the meet.",
              },
              {
                step: 4,
                title: "Get Moving Again",
                desc: "Your developer helps you fix the issue or build your idea forward. Your code stays private, you stay in control, and there's no long-term commitment.",
              },
            ].map((item) => (
              <div key={item.step} className="flex gap-4">
                <div className="w-8 h-8 rounded-full bg-white text-black text-sm font-bold flex items-center justify-center shrink-0">
                  {item.step}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="text-xs text-gray-400 mt-1 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* SAFETY & PRIVACY */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.7 }}
          className="mt-12"
        >
          <h2 className="text-xs font-semibold tracking-[0.15em] text-gray-500 uppercase mb-4">
            Your Safety & Privacy
          </h2>
          <div className="bg-white/[0.04] border border-white/5 rounded-xl p-5 sm:p-6 space-y-4">
            {[
              {
                icon: <Shield className="w-4 h-4" />,
                title: "Verified Developers",
                desc: "Every consultant on Lokips is thoroughly vetted — authenticated identity, verified skills, and bound by strict confidentiality agreements. You're never handed to a random freelancer.",
              },
              {
                icon: <Lock className="w-4 h-4" />,
                title: "No Video, No Screenshots",
                desc: "Your calls are never video recorded. Screen sharing is read-only for the developer — copy, paste, and screenshot are technically disabled. Your code cannot leave the session.",
              },
              {
                icon: <BookOpen className="w-4 h-4" />,
                title: "Your Code Stays Yours",
                desc: "Lokips enforces a strict code privacy policy. Developers are prohibited from saving, sharing, or reusing any code shown during the consultation. Violations result in immediate removal from the platform.",
              },
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-primary/20 text-primary flex items-center justify-center shrink-0">
                  {item.icon}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="text-xs text-gray-400 mt-0.5 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Spacer for floating CTA */}
        <div className="h-28" />
      </div>

      {/* Floating CTA Bar */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.8 }}
        className="fixed bottom-0 left-0 right-0 z-40"
      >
        <div className="bg-black/80 backdrop-blur-xl border-t border-white/10">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
            <div className="hidden sm:flex items-center gap-4 text-xs text-gray-400">
              <span className="flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5" /> Free Booking
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Help in 15 min
              </span>
              <span className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" /> Verified Developers
              </span>
            </div>
            <Button
              onClick={() => {
                if (isAuthed()) {
                  navigate("/book");
                } else {
                  navigate("/manage?redirect=book");
                }
              }}
              className="bg-white text-black hover:bg-gray-200 rounded-full px-8 py-2.5 text-sm font-semibold w-full sm:w-auto ml-auto"
            >
              Book Meet
              <ArrowRight className="ml-1.5 w-4 h-4" />
            </Button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
