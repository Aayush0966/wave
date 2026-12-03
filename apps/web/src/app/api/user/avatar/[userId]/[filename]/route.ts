import { createContext } from "@wave/api";
import {
	profilePhotoUrl,
	readProfilePhoto,
	validProfilePhotoFilename,
} from "@wave/api/profile-photo";
import { prisma } from "@wave/db";

export async function GET(
	request: Request,
	{ params }: { params: Promise<{ userId: string; filename: string }> },
) {
	const { userId, filename } = await params;
	if (!validProfilePhotoFilename(filename))
		return new Response(null, { status: 404 });
	if (!(await createContext(request)).session)
		return new Response(null, { status: 401 });
	const profile = await prisma.user.findUnique({
		where: { id: userId },
		select: { image: true },
	});
	if (profile?.image !== profilePhotoUrl(userId, filename))
		return new Response(null, { status: 404 });
	try {
		const photo = await readProfilePhoto(filename);
		if (!photo) return new Response(null, { status: 404 });
		return new Response(photo, {
			headers: {
				"Content-Type": "image/jpeg",
				"Cache-Control": "private, max-age=300",
				"X-Content-Type-Options": "nosniff",
			},
		});
	} catch {
		return new Response(null, { status: 502 });
	}
}
