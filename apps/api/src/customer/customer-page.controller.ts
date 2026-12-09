import { Controller, Get, Res } from '@nestjs/common';
import { join } from 'node:path';
import type { Response } from 'express';
import { Public } from '../auth/decorators';

const file = (name: string) => join(__dirname, '..', '..', 'public', name);

/** Phone menu opened from a table QR: /t/<restaurantCode>/<qrToken>. Not under /v1. */
@Controller()
export class CustomerPageController {
  @Public()
  @Get('t/:code/:token')
  page(@Res() res: Response) {
    res.sendFile(file('menu.html'));
  }

  @Public()
  @Get('customer/menu.js')
  script(@Res() res: Response) {
    res.type('js').sendFile(file('menu.js'));
  }

  @Public()
  @Get('customer/menu.css')
  style(@Res() res: Response) {
    res.type('css').sendFile(file('menu.css'));
  }
}
