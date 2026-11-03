export class AppError extends Error {
  constructor(public code:string,message:string,public status=400,public retryAfter?:number){super(message);this.name='AppError'}
}
export function sourceError(error:unknown):AppError {
  if(error instanceof AppError)return error;
  if(error instanceof Error&&/timeout|abort/i.test(error.name+' '+error.message))return new AppError('SOURCE_TIMEOUT','The flight search took too long. Try another batch shortly.',503,60);
  return new AppError('SOURCE_UNAVAILABLE','Flight prices are temporarily unavailable. Your saved trips and previous prices are safe.',503,60);
}
