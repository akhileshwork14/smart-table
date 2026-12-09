import { Module } from '@nestjs/common';
import { CustomerController } from './customer.controller';
import { CustomerPageController } from './customer-page.controller';
import { CustomerGuard } from './customer.guard';
import { CustomerService } from './customer.service';

@Module({ controllers: [CustomerController, CustomerPageController], providers: [CustomerService, CustomerGuard] })
export class CustomerModule {}
