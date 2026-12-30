import {
    CallHandler,
    ExecutionContext,
    Injectable,
    NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import { mergeMap, Observable } from 'rxjs';

import { resolveMediaUrls } from './media-url';

// Ghép URL đầy đủ cho mọi tệp trong response, theo host mà client đã dùng để gọi API.
@Injectable()
export class MediaUrlInterceptor implements NestInterceptor {
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
        if (context.getType() !== 'http') {
            return next.handle();
        }

        const host = context.switchToHttp().getRequest<Request>().hostname;

        return next.handle().pipe(mergeMap((body) => resolveMediaUrls(body, host)));
    }
}
