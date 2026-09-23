import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Hash,
  Star,
  HelpCircle,
  CheckCircle2,
} from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import {
  getBookings,
  HELP_URL,
  Booking,
  KindTag,
  StatusTag,
  DetailGroup,
  DetailRow,
} from "./Index";

// ─── Responsive hook ──────────────────────────────────────────────────────────
function useMobile(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth <= breakpoint : false,
  );
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= breakpoint);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  return isMobile;
}

// ─── Detail page ──────────────────────────────────────────────────────────────
export default function BookingDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isMobile = useMobile();
  const booking = getBookings().find((b) => b.id === id);

  if (!booking) {
    return (
      <div style={{ minHeight: "100vh", background: "#0a0a0a", color: "#ffffff", fontFamily: "inherit" }}>
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 10,
            background: "rgba(10,10,10,0.95)",
            backdropFilter: "blur(12px)",
            borderBottom: "1px solid rgba(255,255,255,0.06)",
            padding: "14px 20px",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <button
            onClick={() => navigate("/manage")}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              color: "#9ca3af",
              background: "none",
              border: "none",
              cursor: "pointer",
              fontSize: 14,
              fontWeight: 500,
              padding: "12px 14px",
              minWidth: 44,
              minHeight: 44,
              borderRadius: 8,
            }}
          >
            <ArrowLeft style={{ width: 16, height: 16 }} /> Back to Bookings
          </button>
        </div>
        <div style={{ maxWidth: isMobile ? "none" : 560, margin: "0 auto", padding: isMobile ? "40px 16px" : "60px 20px", textAlign: "center" }}>
          <p style={{ fontSize: 16, color: "#9ca3af" }}>Booking not found.</p>
          <button
            onClick={() => navigate("/manage")}
            style={{
              marginTop: 16,
              padding: "10px 22px",
              background: "#0ea5e9",
              color: "#fff",
              border: "none",
              borderRadius: 22,
              fontSize: 14,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Back to Bookings
          </button>
        </div>
      </div>
    );
  }

  const isExisting = booking.kind === "existing";
  const isEnterprise = booking.kind === "enterprise";
  const isCompleted = booking.status === "completed";
  const isCanceled = booking.status === "canceled";

  return (
    <div style={{ minHeight: "100vh", background: "#0a0a0a", color: "#ffffff", fontFamily: "inherit" }}>
      {/* Top bar */}
      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 10,
          background: "rgba(10,10,10,0.95)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          padding: "14px 20px",
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
          <button
            onClick={() => navigate("/manage")}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              color: "#9ca3af",
              background: "none",
              border: "none",
              cursor: "pointer",
              fontSize: 14,
              fontWeight: 500,
              padding: "12px 14px",
              minWidth: 44,
              minHeight: 44,
              borderRadius: 8,
            }}
          >
            <ArrowLeft style={{ width: 16, height: 16 }} /> {isMobile ? "Back" : "Back to Bookings"}
          </button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 13, color: "#6b7280", fontWeight: 600 }}>Booking Details</span>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        style={{ maxWidth: isMobile ? "none" : 560, margin: "0 auto", padding: isMobile ? "20px 16px 60px" : "32px 20px 80px" }}

      >
        {/* Tags */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          <KindTag kind={booking.kind} />
          <StatusTag status={booking.status} />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 7,
            marginBottom: 24,
            fontSize: 13,
            fontWeight: 700,
            color: "#38bdf8",
          }}
        >
          <Hash style={{ width: 14, height: 14 }} /> {booking.bookingId}
        </div>

        {/* Contact */}
        <DetailGroup title={isEnterprise ? "Lokips Account" : "Contact"}>
          <DetailRow label="Name" value={booking.name} />
          <DetailRow label="Email" value={booking.email} />
          <DetailRow label="Phone" value={booking.phone} />
          {!isExisting && !isEnterprise && booking.age && <DetailRow label="Age" value={booking.age} />}
        </DetailGroup>

        {/* Project / issue details */}
        {isEnterprise ? (
          <>
            <DetailGroup title="Enterprise Contact">
              {booking.companyName && <DetailRow label="Company" value={booking.companyName} />}
              {booking.companyIndustry && <DetailRow label="Industry" value={booking.companyIndustry} />}
              {booking.companyCountry && <DetailRow label="Country" value={booking.companyCountry} />}
              {booking.contactPhone && <DetailRow label="Contact Phone" value={booking.contactPhone} />}
              {booking.companyEmail && <DetailRow label="Company Email" value={booking.companyEmail} />}
              {booking.representativeName && <DetailRow label="Representative" value={booking.representativeName} />}
              {booking.representativeEmail && <DetailRow label="Representative Email" value={booking.representativeEmail} />}
            </DetailGroup>
            {booking.projectDescription && (
              <DetailGroup title="Enterprise Request">
                <DetailRow label="Issue / Project Description" value={booking.projectDescription} block />
              </DetailGroup>
            )}
          </>
        ) : isExisting ? (
          <DetailGroup title="Issue Details">
            {booking.techStacks && <DetailRow label="Tech Stacks" value={booking.techStacks.join(", ")} />}
            {booking.framework && <DetailRow label="Framework / Library" value={booking.framework} />}
            {booking.issueType && (
              <DetailRow
                label="Issue Type"
                value={booking.issueType + (booking.otherIssue ? ` — ${booking.otherIssue}` : "")}
              />
            )}
            {booking.severity && <DetailRow label="Severity" value={booking.severity} />}
            {booking.issue && <DetailRow label="Description" value={booking.issue} block />}
            {booking.instructions && <DetailRow label="Instructions" value={booking.instructions} block />}
          </DetailGroup>
        ) : (
          <DetailGroup title="Project Details">
            {booking.industry && <DetailRow label="Industry" value={booking.industry} />}
            {booking.background && <DetailRow label="Background" value={booking.background} />}
            {booking.helpArea && <DetailRow label="Help Area" value={booking.helpArea} />}
            {booking.projectDetails && <DetailRow label="Explanation" value={booking.projectDetails} block />}
          </DetailGroup>
        )}

        {/* Meeting outcome */}
        <DetailGroup title="Decided in the Meeting">
          <DetailRow label="Pricing" value={booking.price} />
          <DetailRow label="Timeline" value={booking.timeline} />
        </DetailGroup>

        {/* Dates */}
        <DetailGroup title="Dates">
          <DetailRow label="Booked on" value={booking.bookedDate} />
          {booking.requestedAt && <DetailRow label="Requested at" value={new Date(booking.requestedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) + " IST"} />}
          {booking.acceptedAt && <DetailRow label="Accepted at" value={new Date(booking.acceptedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) + " IST"} />}
          {isCompleted && booking.completedDate && <DetailRow label="Completed on" value={booking.completedDate} />}
          {isCanceled && booking.canceledAt && <DetailRow label="Canceled on" value={new Date(booking.canceledAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) + " IST"} />}
        </DetailGroup>

        {/* Rating (completed only) */}
        {isCompleted && <RatingSection />}

        {/* Help button */}
        <a
          href={HELP_URL}
          target="_blank"
          rel="noreferrer"
          style={{
            marginTop: 22,
            width: "100%",
            height: 46,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            background: "rgba(255,255,255,0.06)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: 23,
            color: "#e5e7eb",
            fontSize: 14,
            fontWeight: 600,
            textDecoration: "none",
            boxSizing: "border-box",
          }}
        >
          <HelpCircle style={{ width: 16, height: 16 }} /> Help
        </a>
      </motion.div>
    </div>
  );
}

function RatingSection() {
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);

  return (
    <div
      style={{
        marginTop: 22,
        paddingTop: 20,
        borderTop: "1px solid rgba(255,255,255,0.08)",
      }}
    >
      <h3
        style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: "#6b7280",
          marginBottom: 12,
        }}
      >
        Rate Your Experience
      </h3>

      {submitted ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: "rgba(34,197,94,0.12)",
            border: "1px solid rgba(34,197,94,0.25)",
            borderRadius: 12,
            padding: "12px 16px",
            color: "#4ade80",
            fontSize: 13.5,
            fontWeight: 600,
          }}
        >
          <CheckCircle2 style={{ width: 16, height: 16 }} /> Thanks for your feedback!
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                onMouseEnter={() => setHover(n)}
                onMouseLeave={() => setHover(0)}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 2, display: "flex" }}
              >
                <Star
                  style={{
                    width: 28,
                    height: 28,
                    color: (hover || rating) >= n ? "#eab308" : "#3f3f46",
                    fill: (hover || rating) >= n ? "#eab308" : "none",
                  }}
                />
              </button>
            ))}
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Share your experience..."
            rows={3}
            style={{
              width: "100%",
              padding: "10px 14px",
              border: "1.5px solid rgba(255,255,255,0.12)",
              borderRadius: 12,
              fontSize: 13.5,
              color: "#fff",
              background: "#1a1a1a",
              outline: "none",
              fontFamily: "inherit",
              resize: "none",
              boxSizing: "border-box",
              lineHeight: 1.6,
            }}
          />
          <button
            type="button"
            disabled={rating === 0}
            onClick={() => setSubmitted(true)}
            style={{
              marginTop: 12,
              height: 46,
              padding: "0 22px",
              background: rating === 0 ? "rgba(14,165,233,0.4)" : "#0ea5e9",
              color: "#fff",
              border: "none",
              borderRadius: 21,
              fontSize: 14,
              fontWeight: 700,
              cursor: rating === 0 ? "not-allowed" : "pointer",
            }}
          >
            Submit Feedback
          </button>
        </>
      )}
    </div>
  );
}
