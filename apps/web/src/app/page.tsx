import {
	ArrowRight,
	Camera,
	MessageCircle,
	Mic,
	Moon,
	Phone,
	ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import HorizonScene from "@/components/brand/HorizonScene";
import WaveBackground from "@/components/brand/WaveBackground";
import WaveMark from "@/components/brand/WaveMark";
import ThemeToggle from "@/components/ThemeToggle";

const features = [
	{
		icon: MessageCircle,
		title: "Messages that keep up",
		text: "Replies, reactions, edits, read receipts and typing, all in real time.",
	},
	{
		icon: Mic,
		title: "Say it out loud",
		text: "Voice notes with a live waveform, for the things text gets wrong.",
	},
	{
		icon: Phone,
		title: "Hear their voice",
		text: "Voice and video calls from the WAVE mobile app.",
	},
	{
		icon: Camera,
		title: "Show them",
		text: "Photos, videos, GIFs and a camera built into the conversation.",
	},
	{
		icon: ShieldCheck,
		title: "Your space",
		text: "Block people, mute chats and choose who sees when you're online.",
	},
	{
		icon: Moon,
		title: "Day or night",
		text: "A warm ivory morning or a deep green evening. You pick.",
	},
];

export default function LandingPage() {
	return (
		<div className="hz-paper relative isolate min-h-dvh overflow-x-hidden bg-surface text-ink">
			<WaveBackground className="absolute inset-x-0 top-0 -z-10 h-[68rem] w-full lg:h-[min(100dvh,58rem)]" />
			<header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
				<Link href="/" className="flex items-center gap-3">
					<WaveMark className="w-12" />
					<span className="font-display text-2xl tracking-wide">WAVE</span>
				</Link>
				<nav className="flex items-center gap-2">
					<ThemeToggle />
					<Link
						href="/auth/signin"
						className="rounded-full px-4 py-2.5 font-medium text-sm transition-colors hover:bg-raised"
					>
						Sign in
					</Link>
					<Link
						href="/auth/signup"
						className="hz-button hidden rounded-full px-5 py-2.5 font-medium text-sm sm:block"
					>
						Get started
					</Link>
				</nav>
			</header>

			<main className="mx-auto max-w-6xl px-6">
				<section className="grid items-center gap-14 py-10 lg:grid-cols-[1.15fr_.85fr] lg:py-16">
					<div className="hz-stagger">
						<p className="font-semibold text-gold-ink text-xs uppercase tracking-[0.28em]">
							Private messaging
						</p>
						<h1 className="mt-5 font-display text-6xl leading-[0.98] sm:text-7xl lg:text-8xl">
							Conversations
							<span className="block text-gold-ink italic">come in waves.</span>
						</h1>
						<p className="mt-6 max-w-md text-lg text-muted-ink leading-relaxed">
							Messages, voice notes, photos and calls with the people you care
							about, in a place that feels calm to open.
						</p>
						<div className="mt-9 flex flex-wrap gap-3">
							<Link
								href="/auth/signup"
								className="hz-button group flex items-center gap-2 rounded-full px-7 py-3.5 font-medium"
							>
								Start talking
								<ArrowRight
									size={18}
									className="transition-transform group-hover:translate-x-1"
								/>
							</Link>
							<Link
								href="/auth/signin"
								className="rounded-full border border-line bg-card px-7 py-3.5 font-medium transition-transform hover:-translate-y-px"
							>
								I have an account
							</Link>
						</div>
					</div>
					<div className="relative mx-auto w-full max-w-[21rem]">
						<HorizonScene className="w-full" />
						<div className="absolute top-[46%] -left-4 animate-float sm:-left-20">
							<p className="rounded-3xl rounded-bl-md border border-line bg-their px-5 py-3 text-ink text-sm shadow-float">
								did you see the sunset today?
							</p>
						</div>
						<div
							className="absolute top-[62%] -right-3 animate-float sm:-right-14"
							style={{ animationDelay: "-3.5s" }}
						>
							<p className="hz-own rounded-3xl rounded-br-md px-5 py-3 text-sm shadow-float">
								sending you a photo of it
							</p>
						</div>
					</div>
				</section>

				<section className="py-16">
					<h2 className="text-center font-display text-5xl">
						Everything a good conversation
						<span className="text-gold-ink italic"> needs</span>
					</h2>
					<ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
						{features.map(({ icon: Icon, title, text }) => (
							<li
								key={title}
								className="group rounded-[28px] border border-line bg-card p-7 transition-all duration-300 hover:-translate-y-1 hover:shadow-float"
							>
								<span className="hz-own flex size-12 items-center justify-center rounded-2xl transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
									<Icon size={22} aria-hidden="true" />
								</span>
								<h3 className="mt-5 font-display text-2xl">{title}</h3>
								<p className="mt-2 text-muted-ink text-sm leading-relaxed">
									{text}
								</p>
							</li>
						))}
					</ul>
				</section>

				<section className="hz-own relative my-10 overflow-hidden rounded-[36px] px-8 py-16 text-center">
					<WaveMark className="mx-auto w-20 animate-float" />
					<h2 className="mt-6 font-display text-5xl sm:text-6xl">
						Someone wants to hear from you.
					</h2>
					<Link
						href="/auth/signup"
						className="mt-8 inline-flex items-center gap-2 rounded-full bg-surface px-7 py-3.5 font-medium text-ink transition-transform hover:-translate-y-0.5"
					>
						Create your account
						<ArrowRight size={18} />
					</Link>
				</section>
			</main>

			<footer className="mx-auto flex max-w-6xl items-center justify-between px-6 py-10 text-muted-ink text-xs">
				<span>WAVE</span>
				<span>Made in Kathmandu</span>
			</footer>
		</div>
	);
}
