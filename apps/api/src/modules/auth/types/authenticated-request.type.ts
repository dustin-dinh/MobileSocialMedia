export type AuthenticatedRequest = {
    user: {
        userId: string;
        role?: string;
    };
};