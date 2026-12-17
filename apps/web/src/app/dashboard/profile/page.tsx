import WaveMark from "@/components/brand/WaveMark";
import PageContent from "@/components/dashboard/PageContent";
import PersonAvatar from "@/components/dashboard/PersonAvatar";
import ProfileForm from "@/components/dashboard/ProfileForm";
import { trpc } from "@/lib/trpc-server";

export default async function ProfilePage() {
	const server = await trpc();
	const profile = await server.user.me();
	return (
		<PageContent title="Profile" description="How you appear to other people.">
			<div className="hz-own relative mb-8 flex items-center gap-5 overflow-hidden rounded-[28px] p-6">
				<PersonAvatar
					name={profile.name}
					image={profile.image}
					className="size-20 text-2xl ring-4 ring-current/20"
				/>
				<div className="min-w-0">
					<h2 className="truncate font-display text-4xl">{profile.name}</h2>
					<p className="mt-1 truncate text-sm opacity-75">
						@{profile.username}
					</p>
				</div>
				<WaveMark className="absolute -right-6 -bottom-4 w-44 animate-float opacity-15" />
			</div>
			<ProfileForm initialName={profile.name} />
			<dl className="mt-8 space-y-5 border-gray-100 border-t pt-6 text-sm dark:border-gray-700">
				<div>
					<dt className="text-gray-500 text-xs dark:text-text-secondary">
						Username
					</dt>
					<dd className="mt-1">@{profile.username}</dd>
				</div>
				<div>
					<dt className="text-gray-500 text-xs dark:text-text-secondary">
						Email
					</dt>
					<dd className="mt-1 break-words">{profile.email}</dd>
				</div>
			</dl>
		</PageContent>
	);
}
